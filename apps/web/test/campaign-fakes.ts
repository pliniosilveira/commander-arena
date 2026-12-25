// Shared fakes of the campaign tests (issue 1175): a DM that answers with recorded replies, and the real campaign routes and
// migrations over Node's built-in SQLite, signed in. SYNTHETIC: every reply, name, deck and story here is made up; no card name is
// a real card's.
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { createCampaignApi } from '../src/campaign/api';
import type { DmAnswer, DmApi, DmCall } from '../src/campaign/dm';
import type { PlanReply, SceneReply } from '../src/campaign/schema';
import { CampaignSession, type SessionDeps } from '../src/campaign/session';
import { SESSION_COOKIE } from '../worker/accounts/cookies';
import { sha256Hex } from '../worker/accounts/crypto';
import { D1AccountDb } from '../worker/accounts/store';
import { handleCampaigns } from '../worker/campaigns/routes';
import { D1CampaignDb } from '../worker/campaigns/store';
import { d1Over, ORIGIN, testConfig } from './account-fakes';

export const T0 = Date.UTC(2026, 11, 1);
export const DECK = 'Commander:\n1 Synthetic Wanderer (SYN) 1\n\nDeck:\n99 Forest';

export const PLAN: PlanReply = {
  message: 'A short mystery in a drowned city. Want it darker or lighter?',
  title: 'The Drowned Bell',
  pitch: 'A bell rings under the sea, and the city above goes quiet.',
  setting: 'A port city on a synthetic plane',
  tone: 'Moody mystery',
  difficulty: 'normal',
  battles: 3,
  scenes: 30,
  secretNotes: 'The harbor master rings the bell.',
};

export function scene(extra: Partial<SceneReply> = {}): SceneReply {
  return {
    narration: 'The tide pulls back from the docks.',
    choices: ['Ask the fishers', 'Follow the sound'],
    characters: [],
    factions: [],
    flagsAdded: [],
    flagsRemoved: [],
    enemyShift: 0,
    secretNotes: null,
    battle: null,
    end: false,
    cards: [],
    questsReleased: [],
    mentions: [],
    ...extra,
  };
}

export const USAGE = { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 };

/** A DM that answers each call with the next recorded reply and keeps every call. */
export class RecordedDm implements DmApi {
  readonly calls: DmCall[] = [];
  private readonly replies: (object | string | Error | DmAnswer)[];
  constructor(...replies: (object | string | Error | DmAnswer)[]) {
    this.replies = replies;
  }
  queue(...replies: (object | string | Error | DmAnswer)[]): void {
    this.replies.push(...replies);
  }
  async create(call: DmCall): Promise<DmAnswer> {
    this.calls.push(call);
    const next = this.replies.shift();
    if (next === undefined) throw new Error('no recorded reply left');
    if (next instanceof Error) throw next;
    if (typeof next === 'object' && 'stopReason' in next) return next as DmAnswer;
    const text = typeof next === 'string' ? next : JSON.stringify(next);
    // Streamed in two pieces, as the API would.
    call.onText?.(text.slice(0, 40));
    call.onText?.(text.slice(40));
    return {
      text,
      stopReason: 'end_turn',
      model: call.role === 'planner' ? 'claude-sonnet-5-5' : 'claude-haiku-5-5',
      usage: USAGE,
    };
  }
}

export async function backend() {
  const d1 = d1Over(new DatabaseSync(':memory:'));
  const accounts = new D1AccountDb(d1);
  await accounts.createUser(
    { id: 'user-1', displayName: 'Ada', createdAt: T0 },
    { provider: 'github', providerUserId: '1' },
  );
  const token = 'synthetic-token';
  await accounts.createSession(await sha256Hex(token), {
    userId: 'user-1',
    createdAt: T0,
    expiresAt: T0 + 1_000_000,
  });
  const config = {
    accounts: testConfig(
      accounts,
      async () => new Response(null),
      () => T0,
    ),
    campaigns: new D1CampaignDb(d1),
  };
  const fetchFn = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if ((init.method ?? 'GET') !== 'GET') headers.set('origin', ORIGIN);
    headers.set('cookie', `${SESSION_COOKIE}=${token}`);
    return handleCampaigns(new Request(`${ORIGIN}${path}`, { ...init, headers }), config);
  };
  return { d1, campaigns: createCampaignApi(fetchFn) };
}

export async function playing(dm: RecordedDm, extra: Partial<SessionDeps> = {}, deck = DECK) {
  const { campaigns, d1 } = await backend();
  const session = await CampaignSession.create(
    { dm, campaigns, ...extra },
    { deck, length: 'short', frequency: 'normal', request: 'A sea mystery' },
  );
  if (session === null) throw new Error('no session');
  dm.queue(PLAN);
  expect(await session.proposePlan(null)).toEqual({ ok: true });
  expect(await session.acceptPlan()).toEqual({ ok: true });
  return { session, campaigns, d1 };
}
