/**
 * The page's side of the campaigns API (`worker/campaigns/routes.ts`): plain `fetch` to the site's own `/api/campaigns` addresses,
 * with the session cookie. Campaigns need a signed-in player on the site where accounts work; anywhere else every call is refused
 * (404), and the screen says sign-in is needed.
 */
import type {
  CampaignCreate,
  CampaignRecord,
  CampaignSave,
  CampaignSummary,
  SceneRecord,
} from '../../worker/campaigns/rules';
import { AccountApiError, type AccountFetch, checked } from '../account/api';

export type { CampaignCreate, CampaignRecord, CampaignSave, CampaignSummary, SceneRecord };

export type SaveResult =
  | { readonly kind: 'saved'; readonly version: number; readonly sceneCount: number }
  /** Another tab or device saved first: reload the campaign, never overwrite it. */
  | { readonly kind: 'conflict'; readonly version: number }
  | { readonly kind: 'scene cap' };

export interface CampaignApi {
  list(): Promise<readonly CampaignSummary[]>;
  /** The new campaign, or null when the player already has the most campaigns. */
  create(input: CampaignCreate): Promise<CampaignSummary | null>;
  /** The campaign and its last scenes, oldest first. */
  open(id: string): Promise<{ campaign: CampaignRecord; scenes: readonly SceneRecord[] }>;
  /** Up to 50 scenes before `before`, oldest first: a page of the journal. */
  scenes(id: string, before: number): Promise<readonly SceneRecord[]>;
  save(id: string, input: CampaignSave): Promise<SaveResult>;
  remove(id: string): Promise<void>;
}

function field<T>(body: unknown, name: string): T {
  const value = (body as Record<string, unknown> | null)?.[name];
  if (value === undefined) throw new AccountApiError(502, `the server sent no ${name}`);
  return value as T;
}

export function createCampaignApi(fetchFn: AccountFetch): CampaignApi {
  const send = (path: string, method: string, body?: unknown) =>
    fetchFn(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const at = (id: string) => `/api/campaigns/${encodeURIComponent(id)}`;
  return {
    async list() {
      return field(await checked(await send('/api/campaigns', 'GET')), 'campaigns');
    },
    async create(input) {
      const answer = await send('/api/campaigns', 'POST', input);
      if (answer.status === 409) return null;
      return field(await checked(answer), 'campaign');
    },
    async open(id) {
      const body = await checked(await send(at(id), 'GET'));
      return { campaign: field(body, 'campaign'), scenes: field(body, 'scenes') };
    },
    async scenes(id, before) {
      return field(await checked(await send(`${at(id)}/scenes?before=${before}`, 'GET')), 'scenes');
    },
    async save(id, input) {
      const answer = await send(at(id), 'PUT', input);
      if (answer.status === 409) {
        const version = field<number>(await answer.json(), 'version');
        return { kind: 'conflict', version };
      }
      if (answer.status === 413) {
        const body = (await answer
          .clone()
          .json()
          .catch(() => null)) as { error?: unknown } | null;
        if (body?.error === 'scene cap') return { kind: 'scene cap' };
      }
      const body = await checked(answer);
      return {
        kind: 'saved',
        version: field<number>(body, 'version'),
        sceneCount: field<number>(body, 'sceneCount'),
      };
    },
    async remove(id) {
      const answer = await send(at(id), 'DELETE');
      if (answer.status !== 204) await checked(answer);
    },
  };
}
