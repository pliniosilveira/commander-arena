/**
 * The multiplayer tables API (SPEC 4.5, issue 753), next to the accounts in the Worker (`../index.ts`):
 *
 * - `POST /api/tables`: a signed-in host creates a table and gets its id, `{ id }`, for the invite link.
 * - `GET /api/tables/<id>/ws?role=host|guest&peer=<peer id>`: a page's WebSocket to the table's Durable Object, which passes the
 *   WebRTC offers, answers and ICE candidates between the host and each guest (`relay.ts`). A guest needs no account; the host's
 *   socket is accepted only with the session of the account that created the table.
 * - `POST /api/tables/<id>/status?peer=<peer id>`: whether the table exists, its host is here and there is room,
 *   `{ hostOnline, full }`, or 404: what a guest's page asks before joining and when its socket cannot open (a refused WebSocket
 *   tells the page nothing). A POST, because a browser sends no `Origin` with a same-site GET.
 * - `POST /api/tables/<id>/turn`: short-lived TURN relay credentials for a page of the table (`turn.ts`), within a cap per table
 *   and a cap per host account. `{ iceServers }`, or 503 when the relay is not set up.
 *
 * Tables exist only where accounts work (the production origin; `wrangler dev` with `AUTH_ORIGIN` set), since only a signed-in host
 * creates one. Every route asks for the site's own `Origin`, the WebSocket included: a page of another site cannot open a table's
 * socket or spend its relay credentials with a player's cookie.
 */

import { randomToken } from '../accounts/crypto';
import { type AccountsConfig, json, refuse } from '../accounts/http';
import { sameOrigin, sessionOf } from '../accounts/routes';
import { USER_HEADER } from './table-object';
import { mintIceServers, type TurnKey } from './turn';
import { DAY_MS, MAX_TABLES_PER_DAY, MAX_TURN_PER_DAY, type UsageDb } from './usage';

export const TABLES_PREFIX = '/api/tables';

/** The Durable Object namespace of the tables, as far as the routes use it. */
export interface TableNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface TablesConfig {
  readonly accounts: AccountsConfig;
  readonly tables: TableNamespace;
  readonly usage: UsageDb;
  /** The TURN key, or null when the two secrets are not set: then there is no relay. */
  readonly turnKey: TurnKey | null;
}

/** A table id: 12 random bytes in base64url, 16 characters, short enough for a chat message and too many to guess. */
export function newTableId(): string {
  return randomToken(12);
}

export function isTableId(value: string): boolean {
  return /^[A-Za-z0-9_-]{16}$/.test(value);
}

export function isTablesPath(pathname: string): boolean {
  return pathname === TABLES_PREFIX || pathname.startsWith(`${TABLES_PREFIX}/`);
}

/** A request to the table's object on an internal path; the host's user id rides in a header the page cannot set. */
function internal(
  config: TablesConfig,
  tableId: string,
  path: string,
  init: RequestInit & { readonly userId?: string },
  original?: Request,
): Promise<Response> {
  const stub = config.tables.get(config.tables.idFromName(tableId));
  const headers = new Headers(original?.headers);
  headers.delete(USER_HEADER);
  // The object needs no cookie: the Worker checked the session already.
  headers.delete('cookie');
  if (init.userId !== undefined) headers.set(USER_HEADER, init.userId);
  const url = new URL(original?.url ?? 'https://table.invalid/');
  const target = `https://table.invalid${path}${url.search}`;
  return stub.fetch(
    new Request(target, { method: init.method ?? 'GET', headers, body: init.body ?? null }),
  );
}

export async function handleTables(
  request: Request,
  config: TablesConfig | null,
): Promise<Response> {
  const url = new URL(request.url);
  if (config === null || url.origin !== config.accounts.origin) {
    return refuse(404, 'no multiplayer tables on this host');
  }
  // A WebSocket request carries the page's Origin too (RFC 6455, section 4.1): checked for every route here.
  if (!sameOrigin(request)) return refuse(403, 'cross-site request refused');
  const accounts = config.accounts;
  const day = Math.floor(accounts.now() / DAY_MS);

  try {
    if (url.pathname === TABLES_PREFIX) {
      if (request.method !== 'POST') return refuse(405, 'only POST');
      const session = await sessionOf(accounts, request);
      if (session === null) return refuse(401, 'sign in to invite friends');
      if (!(await config.usage.take(session.userId, 'table', day, MAX_TABLES_PER_DAY))) {
        return refuse(429, 'too many tables today');
      }
      const id = newTableId();
      const created = await internal(config, id, '/init', {
        method: 'POST',
        userId: session.userId,
      });
      if (!created.ok) return refuse(503, 'the table could not be created');
      return json(201, { id });
    }

    const match = /^\/api\/tables\/([^/]+)\/(ws|turn|status)$/.exec(url.pathname);
    if (match === null) return refuse(404, 'unknown path');
    const [, tableId = '', what] = match;
    if (!isTableId(tableId)) return refuse(404, 'no such table');

    if (what === 'status') {
      if (request.method !== 'POST') return refuse(405, 'only POST');
      const peer = url.searchParams.get('peer');
      const query = peer !== null && /^[A-Za-z0-9_-]{16,64}$/.test(peer) ? `?peer=${peer}` : '';
      return internal(config, tableId, `/status${query}`, { method: 'GET' });
    }

    if (what === 'ws') {
      if (request.method !== 'GET') return refuse(405, 'only GET');
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return refuse(426, 'expected a WebSocket');
      }
      const role = url.searchParams.get('role');
      if (role !== 'host' && role !== 'guest') return refuse(400, 'bad role');
      const session = role === 'host' ? await sessionOf(accounts, request) : null;
      if (role === 'host' && session === null) return refuse(401, 'not signed in');
      return internal(
        config,
        tableId,
        '/ws',
        session === null ? {} : { userId: session.userId },
        request,
      );
    }

    // what === 'turn'
    if (request.method !== 'POST') return refuse(405, 'only POST');
    if (config.turnKey === null) return refuse(503, 'no relay is set up');
    const granted = await internal(config, tableId, '/grant', { method: 'POST' });
    if (!granted.ok) {
      return granted.status === 429
        ? refuse(429, 'this table has used its relay credentials')
        : refuse(404, 'no such table');
    }
    const { hostUserId } = (await granted.json()) as { hostUserId: string };
    if (!(await config.usage.take(hostUserId, 'turn', day, MAX_TURN_PER_DAY))) {
      return refuse(429, 'the host has used today’s relay credentials');
    }
    const iceServers = await mintIceServers(config.turnKey, accounts.fetch);
    if (iceServers === null) return refuse(502, 'the relay service did not answer');
    return json(200, { iceServers });
  } catch {
    // Nothing about the request is echoed or logged.
    return refuse(503, 'the table service is not available right now');
  }
}
