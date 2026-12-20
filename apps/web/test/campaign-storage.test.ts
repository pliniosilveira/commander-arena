// The campaigns' storage (issue 1175): the records' checks, `D1CampaignDb` with the real migrations over Node's built-in SQLite as a
// stand-in for D1, the routes, and the page's client against them. SYNTHETIC: every id, title, deck and scene here is made up.
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, test } from 'vitest';
import { createCampaignApi } from '../src/campaign/api';
import { pack, unpack } from '../src/campaign/codec';
import { SESSION_COOKIE } from '../worker/accounts/cookies';
import { sha256Hex } from '../worker/accounts/crypto';
import { D1AccountDb, type D1Database } from '../worker/accounts/store';
import { handleCampaigns } from '../worker/campaigns/routes';
import {
  CAMPAIGN_LIMITS,
  type CampaignCreate,
  type CampaignSave,
  readCreate,
  readSave,
} from '../worker/campaigns/rules';
import { D1CampaignDb } from '../worker/campaigns/store';
import { d1Over, ORIGIN, testConfig } from './account-fakes';

const T0 = Date.UTC(2026, 11, 1);
const USER = 'user-1';
const OTHER = 'user-2';
const ID_A = 'AAAAAAAAAAAAAAAA';
const ID_B = 'BBBBBBBBBBBBBBBB';

function newCampaign(title = 'The Sunken Library'): CampaignCreate {
  return { title, deck: '1 Synthetic Commander\n99 Forest', state: 'c3RhdGU', costCents: 0 };
}

function saveOf(baseVersion: number, extra: Partial<CampaignSave> = {}): CampaignSave {
  return { ...newCampaign(), baseVersion, status: 'active', state: 'bmV3', ...extra };
}

async function database() {
  const d1 = d1Over(new DatabaseSync(':memory:'));
  const accounts = new D1AccountDb(d1);
  for (const [id, provider] of [
    [USER, '1'],
    [OTHER, '2'],
  ] as const) {
    await accounts.createUser(
      { id, displayName: id, createdAt: T0 },
      { provider: 'github', providerUserId: provider },
    );
  }
  return { d1, accounts, campaigns: new D1CampaignDb(d1) };
}

async function countOf(d1: D1Database, table: string): Promise<number> {
  const row = await d1.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
  return row?.n ?? -1;
}

describe('the records', () => {
  test('a new campaign needs a title, a deck within size, packed state and a cost', () => {
    expect(readCreate(newCampaign())).toEqual(newCampaign());
    expect(readCreate({ ...newCampaign(), title: '  ' })).toMatch(/^title/);
    expect(readCreate({ ...newCampaign(), title: 'x'.repeat(121) })).toMatch(/^title/);
    expect(readCreate({ ...newCampaign(), deck: 'x'.repeat(32_769) })).toMatch(/^deck/);
    expect(readCreate({ ...newCampaign(), state: 'not packed!' })).toMatch(/^state/);
    expect(readCreate({ ...newCampaign(), state: '' })).toMatch(/^state/);
    expect(readCreate({ ...newCampaign(), costCents: -1 })).toMatch(/^costCents/);
    expect(readCreate({ ...newCampaign(), costCents: 1.5 })).toMatch(/^costCents/);
    expect(readCreate(null)).toBe('expected an object');
  });

  test('a save also names its base version and status, and at most one packed scene', () => {
    expect(readSave(saveOf(3))).toEqual(saveOf(3));
    expect(readSave(saveOf(3, { scene: 'c2NlbmU' }))).toEqual(saveOf(3, { scene: 'c2NlbmU' }));
    expect(readSave({ ...saveOf(3), baseVersion: 0 })).toMatch(/^baseVersion/);
    expect(readSave({ ...saveOf(3), status: 'paused' })).toMatch(/^status/);
    expect(readSave(saveOf(3, { scene: 'x'.repeat(16_385) }))).toMatch(/^scene/);
  });

  test('state and scenes are packed and unpacked unchanged', async () => {
    const value = {
      plan: { public: 'A heist in Ravnica', notes: 'the guide is the traitor' },
      n: [1, 2],
    };
    const packed = await pack(value);
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(readCreate({ ...newCampaign(), state: packed })).not.toBeTypeOf('string');
    expect(await unpack(packed)).toEqual(value);
  });
});

describe('D1CampaignDb over SQLite', () => {
  test('at most 3 campaigns per account, finished ones included; another account has its own 3', async () => {
    const { campaigns } = await database();
    for (const id of ['c1', 'c2', 'c3']) {
      expect(await campaigns.create(USER, id, newCampaign(id), T0, `w-${id}`)).toMatchObject({
        id,
        title: id,
        status: 'active',
        version: 1,
        sceneCount: 0,
      });
    }
    await campaigns.save(USER, 'c1', saveOf(1, { status: 'finished' }), T0 + 1, 'w-f');
    expect(await campaigns.create(USER, 'c4', newCampaign(), T0, 'w-4')).toBeNull();
    expect(await campaigns.create(OTHER, 'c4', newCampaign(), T0, 'w-5')).not.toBeNull();
    expect((await campaigns.list(USER)).map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(await campaigns.remove(USER, 'c2')).toBe(true);
    expect(await campaigns.create(USER, 'c4', newCampaign(), T0, 'w-6')).not.toBeNull();
  });

  test('a save writes the scene and the row together and raises the version by one', async () => {
    const { campaigns } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    expect(await campaigns.save(USER, 'c1', saveOf(1, { scene: 'b25l' }), T0 + 1, 'w1')).toEqual({
      kind: 'saved',
      version: 2,
      sceneCount: 1,
    });
    expect(await campaigns.save(USER, 'c1', saveOf(2), T0 + 2, 'w2')).toEqual({
      kind: 'saved',
      version: 3,
      sceneCount: 1,
    });
    const opened = await campaigns.get(USER, 'c1');
    expect(opened?.campaign).toMatchObject({ version: 3, sceneCount: 1, state: 'bmV3' });
    expect(opened?.scenes).toEqual([{ seq: 1, text: 'b25l', createdAt: T0 + 1 }]);
  });

  test('a save from an older version is refused, and neither its scene nor its row is written', async () => {
    const { campaigns, d1 } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    await campaigns.save(USER, 'c1', saveOf(1, { scene: 'Zmlyc3Q' }), T0 + 1, 'tab-a');
    // A second tab still holds version 1.
    expect(
      await campaigns.save(
        USER,
        'c1',
        saveOf(1, { scene: 'c3RhbGU', state: 'b2xk' }),
        T0 + 2,
        'tab-b',
      ),
    ).toEqual({ kind: 'conflict', version: 2 });
    expect(await countOf(d1, 'campaign_scenes')).toBe(1);
    expect((await campaigns.get(USER, 'c1'))?.campaign.state).toBe('bmV3');
  });

  test('no scene past 500; a save without a scene still goes through at the cap', async () => {
    const { campaigns, d1 } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    await d1
      .prepare('UPDATE campaigns SET scene_count = ? WHERE campaign_id = ?')
      .bind(CAMPAIGN_LIMITS.scenes, 'c1')
      .run();
    expect(await campaigns.save(USER, 'c1', saveOf(1, { scene: 'bGFzdA' }), T0, 'w1')).toEqual({
      kind: 'scene cap',
    });
    expect(await countOf(d1, 'campaign_scenes')).toBe(0);
    expect(await campaigns.save(USER, 'c1', saveOf(1, { status: 'finished' }), T0, 'w2')).toEqual({
      kind: 'saved',
      version: 2,
      sceneCount: CAMPAIGN_LIMITS.scenes,
    });
  });

  test('opening sends the last 5 scenes oldest first; the journal pages back from any scene', async () => {
    const { campaigns } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    for (let n = 1; n <= 8; n += 1) {
      await campaigns.save(USER, 'c1', saveOf(n, { scene: `c2NlbmU${n}` }), T0 + n, `w${n}`);
    }
    expect((await campaigns.get(USER, 'c1'))?.scenes.map((s) => s.seq)).toEqual([4, 5, 6, 7, 8]);
    expect((await campaigns.scenes(USER, 'c1', 4, 2)).map((s) => s.seq)).toEqual([2, 3]);
    expect((await campaigns.scenes(USER, 'c1', 501, 50)).map((s) => s.seq)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  test("a player never reads, saves or deletes another player's campaign", async () => {
    const { campaigns } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    expect(await campaigns.get(OTHER, 'c1')).toBeNull();
    expect(await campaigns.save(OTHER, 'c1', saveOf(1), T0, 'w1')).toEqual({ kind: 'not found' });
    expect(await campaigns.remove(OTHER, 'c1')).toBe(false);
    expect(await campaigns.list(OTHER)).toEqual([]);
  });

  test('deleting a campaign deletes its scenes; deleting the account deletes both', async () => {
    const { campaigns, accounts, d1 } = await database();
    await campaigns.create(USER, 'c1', newCampaign(), T0, 'w0');
    await campaigns.create(USER, 'c2', newCampaign(), T0, 'w0');
    await campaigns.save(USER, 'c1', saveOf(1, { scene: 'YQ' }), T0, 'w1');
    await campaigns.save(USER, 'c2', saveOf(1, { scene: 'Yg' }), T0, 'w2');
    await campaigns.remove(USER, 'c1');
    expect(await countOf(d1, 'campaign_scenes')).toBe(1);
    await accounts.deleteUser(USER);
    expect(await countOf(d1, 'campaigns')).toBe(0);
    expect(await countOf(d1, 'campaign_scenes')).toBe(0);
  });

  test('the database itself refuses an oversized state or scene', async () => {
    const { campaigns } = await database();
    await expect(
      campaigns.create(USER, 'c1', { ...newCampaign(), state: 'x'.repeat(262_145) }, T0, 'w'),
    ).rejects.toThrow();
    await campaigns.create(USER, 'c2', newCampaign(), T0, 'w');
    await expect(
      campaigns.save(USER, 'c2', saveOf(1, { scene: 'x'.repeat(16_385) }), T0, 'w1'),
    ).rejects.toThrow();
  });
});

describe('the routes and the page client', () => {
  const TOKEN = 'synthetic-session-token';
  let env: Awaited<ReturnType<typeof database>>;
  let ids: string[];

  beforeEach(async () => {
    env = await database();
    await env.accounts.createSession(await sha256Hex(TOKEN), {
      userId: USER,
      createdAt: T0,
      expiresAt: T0 + 1_000_000,
    });
    ids = [ID_A, ID_B, 'CCCCCCCCCCCCCCCC', 'DDDDDDDDDDDDDDDD', 'EEEEEEEEEEEEEEEE'];
  });

  function config() {
    const accounts = testConfig(
      env.accounts,
      async () => new Response(null),
      () => T0,
    );
    let n = 0;
    return {
      accounts,
      campaigns: env.campaigns,
      // Campaign ids and write ids, in turn.
      newId: () => (n % 2 === 0 ? (ids[n++ / 2] ?? 'x') : `write-${n++}`),
    };
  }

  function browser(options: { cookie?: boolean; origin?: string; host?: string } = {}) {
    const current = config();
    return async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      const method = init.method ?? 'GET';
      if (method !== 'GET') headers.set('origin', options.origin ?? ORIGIN);
      if (options.cookie !== false) headers.set('cookie', `${SESSION_COOKIE}=${TOKEN}`);
      return handleCampaigns(
        new Request(`${options.host ?? ORIGIN}${path}`, { ...init, method, headers }),
        current,
      );
    };
  }

  test('create, list, open, save, page the journal and delete', async () => {
    const api = createCampaignApi(browser());
    const created = await api.create(newCampaign());
    expect(created).toMatchObject({ id: ID_A, version: 1 });
    expect((await api.list()).map((c) => c.id)).toEqual([ID_A]);
    expect(await api.save(ID_A, saveOf(1, { scene: 'b25l' }))).toEqual({
      kind: 'saved',
      version: 2,
      sceneCount: 1,
    });
    const opened = await api.open(ID_A);
    expect(opened.campaign).toMatchObject({ id: ID_A, version: 2, deck: newCampaign().deck });
    expect(opened.scenes.map((s) => s.text)).toEqual(['b25l']);
    expect((await api.scenes(ID_A, 2)).map((s) => s.seq)).toEqual([1]);
    await api.remove(ID_A);
    expect(await api.list()).toEqual([]);
  });

  test('an older save is a conflict with the current version; the fourth campaign is refused', async () => {
    const api = createCampaignApi(browser());
    await api.create(newCampaign());
    await api.save(ID_A, saveOf(1));
    expect(await api.save(ID_A, saveOf(1))).toEqual({ kind: 'conflict', version: 2 });
    await api.create(newCampaign());
    await api.create(newCampaign());
    expect(await api.create(newCampaign())).toBeNull();
  });

  test('the scene cap is its own answer', async () => {
    const api = createCampaignApi(browser());
    await api.create(newCampaign());
    await env.d1.prepare('UPDATE campaigns SET scene_count = 500').run();
    expect(await api.save(ID_A, saveOf(1, { scene: 'YQ' }))).toEqual({ kind: 'scene cap' });
  });

  test('signed out, another site, another host or a bad id is refused', async () => {
    expect((await browser({ cookie: false })('/api/campaigns')).status).toBe(401);
    const crossSite = await browser({ origin: 'https://evil.test' })('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(newCampaign()),
    });
    expect(crossSite.status).toBe(403);
    expect((await browser({ host: 'https://preview.arena.test' })('/api/campaigns')).status).toBe(
      404,
    );
    expect((await handleCampaigns(new Request(`${ORIGIN}/api/campaigns`), null)).status).toBe(404);
    expect((await browser()('/api/campaigns/short')).status).toBe(404);
    expect((await browser()(`/api/campaigns/${ID_A}/other`)).status).toBe(404);
    expect((await browser()(`/api/campaigns/${ID_A}`)).status).toBe(404);
  });

  test('a body that is too large, not JSON or malformed is refused before the database', async () => {
    const send = browser();
    const big = await send('/api/campaigns', {
      method: 'POST',
      body: 'x'.repeat(CAMPAIGN_LIMITS.bodyBytes + 1),
    });
    expect(big.status).toBe(413);
    expect((await send('/api/campaigns', { method: 'POST', body: '{' })).status).toBe(400);
    const bad = await send('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({ ...newCampaign(), title: '' }),
    });
    expect(bad.status).toBe(400);
    expect(await countOf(env.d1, 'campaigns')).toBe(0);
  });
});
