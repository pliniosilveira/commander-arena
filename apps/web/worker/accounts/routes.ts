/**
 * The accounts API (SPEC 4.4), next to the Archidekt route in the Worker (`../index.ts`):
 *
 * - `GET /api/me`: `{ available, providers, user }`. `available` is false where sign-in does not work (no database, a preview host,
 *   the Vite dev server): the page then hides the account card and works as without accounts.
 * - `GET /api/auth/<google|discord|github>/start` and `/callback`: sign-in (`login.ts`).
 * - `POST /api/auth/logout`: ends this browser's session.
 * - `GET` and `PUT /api/decks`: the player's decks (`decks.ts`).
 * - `GET` and `PUT /api/deck-games`: the finished games of those decks (`deck-games.ts`).
 * - `DELETE /api/account`: removes the user and everything of theirs.
 *
 * Every route that changes something accepts the request only when its `Origin` header is this site's own: a page of another site
 * cannot sign a player out, overwrite their decks or delete their account with the player's cookie. No route sends a CORS header.
 */
import { clearCookie, readCookie, SESSION_COOKIE } from './cookies';
import { sha256Hex } from './crypto';
import { listDeckGames, putDeckGames } from './deck-games';
import { listDecks, putDecks } from './decks';
import { type AccountsConfig, json, refuse } from './http';
import { finishLogin, startLogin } from './login';
import { type ClientCredentials, type Fetch, isProvider, PROVIDER_IDS } from './providers';
import { type AccountDb, D1AccountDb, type D1Database, type Provider } from './store';

const PATHS = ['/api/me', '/api/auth/', '/api/decks', '/api/deck-games', '/api/account'];

export function isAccountsPath(pathname: string): boolean {
  return PATHS.some(
    (path) => pathname === path || (path.endsWith('/') && pathname.startsWith(path)),
  );
}

/** The Worker's bindings the accounts read (`wrangler.jsonc`; each provider's id and secret are set with `wrangler secret put`). */
export interface AccountsEnv {
  readonly DB?: D1Database;
  /** The production origin, such as `https://commander-arena.example.workers.dev`. */
  readonly AUTH_ORIGIN?: string;
  readonly GOOGLE_CLIENT_ID?: string;
  readonly GOOGLE_CLIENT_SECRET?: string;
  readonly DISCORD_CLIENT_ID?: string;
  readonly DISCORD_CLIENT_SECRET?: string;
  readonly GITHUB_CLIENT_ID?: string;
  readonly GITHUB_CLIENT_SECRET?: string;
}

function credentialsOf(id: string | undefined, secret: string | undefined) {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

/** The configuration from the Worker's bindings, or null when accounts are not set up (no database or no origin). */
export function accountsConfig(
  env: AccountsEnv,
  fetchFn: Fetch,
  now: () => number,
  db?: AccountDb,
): AccountsConfig | null {
  const origin = env.AUTH_ORIGIN?.replace(/\/+$/, '');
  const database = db ?? (env.DB === undefined ? undefined : new D1AccountDb(env.DB));
  if (database === undefined || origin === undefined || origin === '') return null;
  const credentials: Partial<Record<Provider, ClientCredentials>> = {};
  const found: Record<Provider, ClientCredentials | undefined> = {
    google: credentialsOf(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    discord: credentialsOf(env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET),
    github: credentialsOf(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
  };
  for (const provider of PROVIDER_IDS) {
    const pair = found[provider];
    if (pair) credentials[provider] = pair;
  }
  return { db: database, fetch: fetchFn, now, origin, credentials };
}

const UNAVAILABLE = { available: false, providers: [], user: null };

/** The signed-in user's id and the hash of their token, or null (no cookie, unknown or ended session). An ended session is removed. */
export async function sessionOf(
  config: AccountsConfig,
  request: Request,
): Promise<{ readonly userId: string; readonly tokenHash: string } | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token === null || token === '') return null;
  const tokenHash = await sha256Hex(token);
  const session = await config.db.findSession(tokenHash);
  if (session === null) return null;
  if (session.expiresAt <= config.now()) {
    await config.db.deleteSession(tokenHash);
    return null;
  }
  return { userId: session.userId, tokenHash };
}

export function sameOrigin(request: Request): boolean {
  return request.headers.get('origin') === new URL(request.url).origin;
}

export async function handleAccounts(
  request: Request,
  config: AccountsConfig | null,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  // Not set up, or a host where the providers would refuse the redirect (a preview version): no accounts here.
  if (config === null || url.origin !== config.origin) {
    return path === '/api/me' ? json(200, UNAVAILABLE) : refuse(404, 'no accounts on this host');
  }
  if (method !== 'GET' && !sameOrigin(request)) return refuse(403, 'cross-site request refused');

  try {
    if (path === '/api/me') {
      if (method !== 'GET') return refuse(405, 'only GET');
      const session = await sessionOf(config, request);
      const user = session === null ? null : await config.db.getUser(session.userId);
      const providers = PROVIDER_IDS.filter((p) => config.credentials[p]);
      return json(200, {
        available: true,
        providers,
        user: user === null ? null : { name: user.displayName, provider: user.provider },
      });
    }

    const login = /^\/api\/auth\/([a-z]+)\/(start|callback)$/.exec(path);
    if (login !== null) {
      const [, provider = '', step] = login;
      if (!isProvider(provider)) return refuse(404, 'unknown provider');
      if (method !== 'GET') return refuse(405, 'only GET');
      return step === 'start'
        ? await startLogin(config, provider)
        : await finishLogin(config, provider, request);
    }

    if (path === '/api/auth/logout') {
      if (method !== 'POST') return refuse(405, 'only POST');
      const session = await sessionOf(config, request);
      if (session !== null) await config.db.deleteSession(session.tokenHash);
      return json(200, { ok: true }, [clearCookie(SESSION_COOKIE)]);
    }

    if (path === '/api/decks') {
      if (method !== 'GET' && method !== 'PUT') return refuse(405, 'only GET or PUT');
      const session = await sessionOf(config, request);
      if (session === null) return refuse(401, 'not signed in');
      return method === 'GET'
        ? await listDecks(config, session.userId)
        : await putDecks(config, session.userId, request);
    }

    if (path === '/api/deck-games') {
      if (method !== 'GET' && method !== 'PUT') return refuse(405, 'only GET or PUT');
      const session = await sessionOf(config, request);
      if (session === null) return refuse(401, 'not signed in');
      return method === 'GET'
        ? await listDeckGames(config, session.userId, url.searchParams.get('after'))
        : await putDeckGames(config, session.userId, request);
    }

    if (path === '/api/account') {
      if (method !== 'DELETE') return refuse(405, 'only DELETE');
      const session = await sessionOf(config, request);
      if (session === null) return refuse(401, 'not signed in');
      await config.db.deleteUser(session.userId);
      return json(200, { ok: true }, [clearCookie(SESSION_COOKIE)]);
    }
  } catch {
    // The database failed. The message is generic: nothing about the request is echoed or logged.
    return refuse(503, 'the account service is not available right now');
  }
  return refuse(404, 'unknown path');
}
