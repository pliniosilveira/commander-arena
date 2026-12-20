/**
 * The campaigns API (issue 1175), next to the accounts in the Worker (`../index.ts`). Every route needs a signed-in player:
 *
 * - `GET /api/campaigns`: the player's campaigns, `{ campaigns: CampaignSummary[] }`.
 * - `POST /api/campaigns`: a new campaign, `CampaignCreate`; 201 `{ campaign }`, or 409 `{ error: 'limit' }` at 3 campaigns.
 * - `GET /api/campaigns/<id>`: `{ campaign: CampaignRecord, scenes }`, the last 5 scenes oldest first.
 * - `GET /api/campaigns/<id>/scenes?before=<seq>`: a page of the journal, `{ scenes }`, up to 50 scenes before `seq`.
 * - `PUT /api/campaigns/<id>`: a save, `CampaignSave`; `{ version, sceneCount }`, 409 `{ error: 'conflict', version }` when
 *   another save came first, 413 `{ error: 'scene cap' }` at 500 scenes.
 * - `DELETE /api/campaigns/<id>`: 204; its scenes go with it.
 *
 * Campaigns exist only where accounts work (the production origin, or `wrangler dev` with `AUTH_ORIGIN` set): elsewhere every
 * route answers 404. A request that changes something must carry the site's own `Origin`.
 */
import { randomToken } from '../accounts/crypto';
import { type AccountsConfig, json, refuse } from '../accounts/http';
import { sameOrigin, sessionOf } from '../accounts/routes';
import { CAMPAIGN_LIMITS, isCampaignId, readCreate, readSave } from './rules';
import type { CampaignDb } from './store';

export const CAMPAIGNS_PREFIX = '/api/campaigns';

export interface CampaignsConfig {
  readonly accounts: AccountsConfig;
  readonly campaigns: CampaignDb;
  /** New campaign ids and save ids; random by default. */
  readonly newId?: () => string;
}

export function isCampaignsPath(pathname: string): boolean {
  return pathname === CAMPAIGNS_PREFIX || pathname.startsWith(`${CAMPAIGNS_PREFIX}/`);
}

/** The JSON body, or the refusal to send: too large, or not JSON. */
async function readBody(request: Request): Promise<unknown | Response> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > CAMPAIGN_LIMITS.bodyBytes) return refuse(413, 'too large');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > CAMPAIGN_LIMITS.bodyBytes) {
    return refuse(413, 'too large');
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return refuse(400, 'not JSON');
  }
}

export async function handleCampaigns(
  request: Request,
  config: CampaignsConfig | null,
): Promise<Response> {
  const url = new URL(request.url);
  if (config === null || url.origin !== config.accounts.origin) {
    return refuse(404, 'no campaigns on this host');
  }
  const method = request.method;
  if (method !== 'GET' && !sameOrigin(request)) return refuse(403, 'cross-site request refused');
  const parts = url.pathname.slice(CAMPAIGNS_PREFIX.length).split('/').filter(Boolean);
  const id = parts[0];
  if (id !== undefined && !isCampaignId(id)) return refuse(404, 'no such campaign');
  if (parts.length > 2 || (parts.length === 2 && parts[1] !== 'scenes')) {
    return refuse(404, 'not found');
  }
  const newId = config.newId ?? (() => randomToken(12));
  const db = config.campaigns;
  const now = config.accounts.now();

  try {
    const session = await sessionOf(config.accounts, request);
    if (session === null) return refuse(401, 'not signed in');
    const user = session.userId;

    if (id === undefined) {
      if (method === 'GET') return json(200, { campaigns: await db.list(user) });
      if (method !== 'POST') return refuse(405, 'only GET or POST');
      const body = await readBody(request);
      if (body instanceof Response) return body;
      const input = readCreate(body);
      if (typeof input === 'string') return refuse(400, input);
      const campaign = await db.create(user, newId(), input, now, newId());
      return campaign === null ? refuse(409, 'limit') : json(201, { campaign });
    }

    if (parts[1] === 'scenes') {
      if (method !== 'GET') return refuse(405, 'only GET');
      const before = Number(url.searchParams.get('before') ?? CAMPAIGN_LIMITS.scenes + 1);
      if (!Number.isSafeInteger(before) || before < 1) return refuse(400, 'before: a scene number');
      return json(200, {
        scenes: await db.scenes(user, id, before, CAMPAIGN_LIMITS.journalPage),
      });
    }

    if (method === 'GET') {
      const found = await db.get(user, id);
      return found === null ? refuse(404, 'no such campaign') : json(200, found);
    }
    if (method === 'DELETE') {
      return (await db.remove(user, id))
        ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
        : refuse(404, 'no such campaign');
    }
    if (method !== 'PUT') return refuse(405, 'only GET, PUT or DELETE');
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const input = readSave(body);
    if (typeof input === 'string') return refuse(400, input);
    const outcome = await db.save(user, id, input, now, newId());
    switch (outcome.kind) {
      case 'saved':
        return json(200, { version: outcome.version, sceneCount: outcome.sceneCount });
      case 'conflict':
        return json(409, { error: 'conflict', version: outcome.version });
      case 'scene cap':
        return refuse(413, 'scene cap');
      case 'not found':
        return refuse(404, 'no such campaign');
    }
  } catch {
    return refuse(503, 'the database is not available, try again');
  }
}
