// The Dungeon Master loop of the campaign mode (issue 1175): the reply checks, the world-state rules, the prompt's order, the API
// request, and whole sessions against a fake DM that answers with recorded replies, saved through the real routes and migrations
// over Node's built-in SQLite. SYNTHETIC: every reply, name, deck and story here is made up; no card name is a real card's.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { createCampaignApi } from '../src/campaign/api';
import { dmBody } from '../src/campaign/claude';
import {
  type DmAnswer,
  type DmApi,
  type DmCall,
  partialNarration,
  readReply,
} from '../src/campaign/dm';
import { campaignBlock, DM_SYSTEM, sceneBlock } from '../src/campaign/prompt';
import {
  type CampaignState,
  newCampaignState,
  type PlanReply,
  type SceneReply,
} from '../src/campaign/schema';
import { CampaignSession, commanderOf, FOLD_AT } from '../src/campaign/session';
import {
  acceptPlan,
  applyScene,
  newChapter,
  scenesLeft,
  withProposal,
} from '../src/campaign/world';
import { SESSION_COOKIE } from '../worker/accounts/cookies';
import { sha256Hex } from '../worker/accounts/crypto';
import { D1AccountDb } from '../worker/accounts/store';
import { handleCampaigns } from '../worker/campaigns/routes';
import { D1CampaignDb } from '../worker/campaigns/store';
import { d1Over, ORIGIN, testConfig } from './account-fakes';

const T0 = Date.UTC(2026, 11, 1);
const DECK = 'Commander:\n1 Synthetic Wanderer (SYN) 1\n\nDeck:\n99 Forest';

const PLAN: PlanReply = {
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

function scene(extra: Partial<SceneReply> = {}): SceneReply {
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
    ...extra,
  };
}

const USAGE = { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 };

/** A DM that answers each call with the next recorded reply and keeps every call. */
class RecordedDm implements DmApi {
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

async function backend() {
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

async function playing(dm: RecordedDm) {
  const { campaigns, d1 } = await backend();
  const session = await CampaignSession.create(
    { dm, campaigns },
    { deck: DECK, length: 'short', request: 'A sea mystery' },
  );
  if (session === null) throw new Error('no session');
  dm.queue(PLAN);
  expect(await session.proposePlan(null)).toEqual({ ok: true });
  expect(await session.acceptPlan()).toEqual({ ok: true });
  return { session, campaigns, d1 };
}

describe('the replies', () => {
  const answer = (text: string, stopReason = 'end_turn'): DmAnswer => ({
    text,
    stopReason,
    model: 'claude-sonnet-5-5',
    usage: USAGE,
  });

  test('a scene in the format is read; anything else is a problem the player can retry', () => {
    expect(readReply('scene', answer(JSON.stringify(scene())))).toEqual({
      ok: true,
      value: scene(),
    });
    expect(readReply('scene', answer('{"narration": "half'))).toMatchObject({ ok: false });
    const tooMany = scene({ choices: ['a', 'b', 'c', 'd', 'e'] });
    expect(readReply('scene', answer(JSON.stringify(tooMany)))).toEqual({
      ok: false,
      problem: expect.stringContaining('choices'),
    });
    const shift = { ...scene(), enemyShift: 2 };
    expect(readReply('scene', answer(JSON.stringify(shift)))).toMatchObject({ ok: false });
    expect(readReply('scene', answer(JSON.stringify(scene()), 'refusal'))).toEqual({
      ok: false,
      problem: 'Claude declined to write this part of the story.',
    });
    expect(readReply('scene', answer(JSON.stringify(scene()), 'max_tokens'))).toMatchObject({
      ok: false,
    });
  });

  test('the narration is shown while the reply streams, escapes and all', () => {
    expect(partialNarration('{"narr')).toBe('');
    expect(partialNarration('{"narration": "The tide')).toBe('The tide');
    expect(partialNarration('{"narration":"A \\"bell\\"\\nrings')).toBe('A "bell"\nrings');
    expect(partialNarration('{"narration":"caf\\u00e9 and')).toBe('café and');
    // An escape cut in half waits for the rest.
    expect(partialNarration('{"narration":"waves\\')).toBe('waves');
    expect(partialNarration('{"narration":"waves\\u00')).toBe('waves');
    expect(partialNarration('{"narration":"done.", "choices": []}')).toBe('done.');
  });
});

describe('the world', () => {
  const base = (): CampaignState =>
    acceptPlan(withProposal(newCampaignState('short', 'x'), PLAN), 0);

  test('characters and factions are replaced by name; facts are added once and removed', () => {
    let state = applyScene(
      base(),
      scene({
        characters: [{ name: 'Mira', card: null, attitude: 'wary', note: 'lost her ship' }],
        flagsAdded: ['the bridge is burned', 'the bell is silent'],
      }),
      1,
    );
    state = applyScene(
      state,
      scene({
        characters: [{ name: 'mira', card: null, attitude: 'ally', note: 'joined the hero' }],
        flagsAdded: ['The bridge is burned'],
        flagsRemoved: ['the bell is silent'],
      }),
      2,
    );
    expect(state.characters).toEqual([
      { name: 'mira', card: null, attitude: 'ally', note: 'joined the hero' },
    ]);
    expect(state.flags).toEqual(['the bridge is burned']);
  });

  test('secret notes change only when the DM rewrites them', () => {
    const kept = applyScene(base(), scene(), 1);
    expect(kept.plan?.secretNotes).toBe(PLAN.secretNotes);
    const changed = applyScene(base(), scene({ secretNotes: 'The mayor rings it.' }), 1);
    expect(changed.plan?.secretNotes).toBe('The mayor rings it.');
  });

  test('a battle waits; an ending finishes the story, but not before its battle', () => {
    const battle = {
      title: 'Ambush',
      boss: false,
      enemy: 'Pirates, fast and reckless.',
      commander: null,
    };
    expect(applyScene(base(), scene({ battle }), 4).pending).toEqual({ spec: battle, scene: 4 });
    expect(applyScene(base(), scene({ end: true }), 4).phase).toBe('finished');
    expect(applyScene(base(), scene({ end: true, battle }), 4).phase).toBe('playing');
  });

  test('the scenes left count from the chapter start and stop at the campaign cap', () => {
    expect(scenesLeft(base(), 0)).toBe(30);
    expect(scenesLeft(base(), 29)).toBe(1);
    expect(scenesLeft(base(), 40)).toBe(0);
    const late = { ...base(), chapterStart: 480 };
    expect(scenesLeft(late, 490)).toBe(10);
    expect(scenesLeft({ ...late, plan: { ...PLAN, scenes: 100 } }, 495)).toBe(5);
  });

  test('a new chapter plans again and keeps the story so far', () => {
    const done = { ...applyScene(base(), scene({ end: true }), 1), summary: 'It ended well.' };
    const next = newChapter(done, 'Now the deep sea');
    expect(next).toMatchObject({
      phase: 'planning',
      chapter: 2,
      summary: 'It ended well.',
      // The old plan leaves the table; its secrets stay with the DM.
      plan: null,
      carriedNotes: PLAN.secretNotes,
    });
    expect(() => newChapter(base(), 'x')).toThrow();
  });
});

describe('the prompt and the request', () => {
  const state = acceptPlan(withProposal(newCampaignState('short', 'x'), PLAN), 0);

  test('the campaign block holds the plan and the secrets; the scene block holds what changes', () => {
    const campaign = campaignBlock(state, 'Synthetic Wanderer');
    expect(campaign).toContain('The harbor master rings the bell.');
    expect(campaign).toContain('Synthetic Wanderer');
    const block = sceneBlock({
      state: { ...state, summary: 'The hero arrived.' },
      recent: [{ seq: 1, scene: { input: null, narration: 'Fog.', choices: [], battle: null } }],
      scenesLeft: 1,
      input: 'I ring the bell',
    });
    expect(block).toContain('The hero arrived.');
    expect(block).toContain('Scene 1\nFog.');
    expect(block).toContain('This is the last scene of the chapter');
    expect(block.endsWith('The player: I ring the bell')).toBe(true);
    expect(block).not.toContain('harbor master');
  });

  test('the request asks for the format, with cache breakpoints after the fixed parts', () => {
    const body = dmBody(
      { role: 'planner', system: DM_SYSTEM, cached: 'campaign', message: 'scene', format: 'scene' },
      'claude-sonnet-5-5',
    ) as {
      output_config: { effort: string; format: { type: string; schema: { properties: object } } };
      system: { cache_control?: object }[];
      messages: { content: { text: string; cache_control?: object }[] }[];
      thinking: object;
    };
    expect(body.thinking).toEqual({ type: 'adaptive' });
    expect(body.output_config.effort).toBe('medium');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(Object.keys(body.output_config.format.schema.properties)[0]).toBe('narration');
    expect(body.system[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(body.messages[0]?.content.map((c) => [c.text, c.cache_control !== undefined])).toEqual([
      ['campaign', true],
      ['scene', false],
    ]);
    const fold = dmBody(
      { role: 'checker', system: 's', cached: null, message: 'm', format: 'fold' },
      'claude-haiku-5-5',
    ) as { output_config: { effort: string } };
    expect(fold.output_config.effort).toBe('low');
  });
});

describe('a campaign session', () => {
  test('plan, change it, accept, then play scenes that are saved and read back', async () => {
    const dm = new RecordedDm();
    const { campaigns } = await backend();
    const session = await CampaignSession.create(
      { dm, campaigns },
      { deck: DECK, length: 'short', request: 'A sea mystery' },
    );
    if (session === null) throw new Error('no session');
    expect(session.commander).toBe('Synthetic Wanderer');
    expect(
      commanderOf('Commander\n1x Synthetic One (syn) 7\n1x Synthetic Two\n\nMainboard\n1x Forest'),
    ).toBe('Synthetic One and Synthetic Two');
    expect(commanderOf('1 Synthetic Lead\n99 Forest')).toBe('Synthetic Lead');

    dm.queue(PLAN, { ...PLAN, tone: 'Dark mystery', message: 'Darker it is.' });
    await session.proposePlan(null);
    await session.proposePlan('Make it darker');
    expect(dm.calls[1]?.message).toContain('The player: Make it darker');
    expect(dm.calls[1]?.message).toContain('The plan on the table');
    expect(session.state.plan?.tone).toBe('Dark mystery');
    expect(session.state.talk.map((t) => t.from)).toEqual(['dm', 'player', 'dm']);
    // The plan's secrets reach the DM only.
    expect(session.state.talk.some((t) => t.text.includes('harbor master'))).toBe(false);
    await session.acceptPlan();
    expect(session.title).toBe('The Drowned Bell');

    const shown: string[] = [];
    dm.queue(scene({ narration: 'Fog rolls over the drowned city.' }), scene());
    expect(await session.play(null, (text) => shown.push(text))).toEqual({ ok: true });
    expect(shown.at(-1)).toBe('Fog rolls over the drowned city.');
    expect(await session.play('Ask the fishers')).toEqual({ ok: true });
    expect(dm.calls[3]?.message).toContain('Scene 1\nFog rolls over the drowned city.');
    expect(dm.calls[3]?.message.endsWith('The player: Ask the fishers')).toBe(true);
    // The fixed parts are the same for every scene: the cache holds.
    expect(dm.calls[3]?.system).toBe(dm.calls[2]?.system);
    expect(dm.calls[3]?.cached).toBe(dm.calls[2]?.cached);

    // Four Sonnet calls of 1000 input and 500 output tokens: 0.007 dollars each.
    expect(session.costCents).toBe(3);
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    expect(reopened.state).toEqual(session.state);
    expect(reopened.sceneCount).toBe(2);
    expect(reopened.recentScenes.map((s) => s.scene.input)).toEqual([null, 'Ask the fishers']);
    expect(reopened.costCents).toBe(3);
  });

  test('a failed call or a malformed reply saves nothing, and the player can retry', async () => {
    const dm = new RecordedDm();
    const { session, campaigns } = await playing(dm);
    dm.queue(new Error('the API key was refused'), '{"narration": 5}', scene());
    expect(await session.play(null)).toEqual({
      ok: false,
      problem: 'The call to Claude failed: the API key was refused.',
    });
    expect(await session.play(null)).toMatchObject({ ok: false });
    expect((await campaigns.open(session.id)).campaign.sceneCount).toBe(0);
    expect(await session.play(null)).toEqual({ ok: true });
    expect(session.sceneCount).toBe(1);
  });

  test('a save from a page that fell behind is refused, and that page must reload', async () => {
    const dm = new RecordedDm();
    const { session, campaigns } = await playing(dm);
    const other = await CampaignSession.open({ dm, campaigns }, session.id);
    dm.queue(scene(), scene());
    expect(await session.play(null)).toEqual({ ok: true });
    expect(await other.play(null)).toMatchObject({ ok: false, reload: true });
    expect((await campaigns.open(session.id)).campaign.sceneCount).toBe(1);
  });

  test('a battle stops the story until it is played', async () => {
    const dm = new RecordedDm();
    const { session } = await playing(dm);
    const battle = { title: 'Ambush', boss: true, enemy: 'Sea raiders.', commander: null };
    dm.queue(scene({ battle }));
    await session.play(null);
    expect(session.state.pending).toEqual({ spec: battle, scene: 1 });
    expect(session.recentScenes[0]?.scene).toMatchObject({ battle: 'Ambush', choices: [] });
    expect(await session.play('Run')).toEqual({
      ok: false,
      problem: 'A battle is waiting: play it before the story goes on.',
    });
  });

  test('every 5 scenes the oldest beyond the last 5 are folded into the summary, by the cheaper model', async () => {
    const dm = new RecordedDm();
    const { session, campaigns } = await playing(dm);
    for (let n = 1; n <= FOLD_AT; n += 1) {
      dm.queue(scene({ narration: `Scene text ${n}.` }));
      await session.play(n === 1 ? null : `Act ${n}`);
    }
    const before = dm.calls.length;
    dm.queue({ summary: 'Scenes one to five happened.' }, scene());
    await session.play('Act 11');
    const fold = dm.calls[before];
    expect(fold?.role).toBe('checker');
    expect(fold?.message).toContain('Scene text 1.');
    expect(fold?.message).toContain('Scene text 5.');
    expect(fold?.message).not.toContain('Scene text 6.');
    const sceneCall = dm.calls[before + 1];
    expect(sceneCall?.message).toContain('Scenes one to five happened.');
    expect(sceneCall?.message).not.toContain('Scene text 5.');
    expect(sceneCall?.message).toContain('Scene text 6.');
    expect(session.state).toMatchObject({
      foldedThrough: 5,
      summary: 'Scenes one to five happened.',
    });

    // Between two folds the DM reads every scene after the summary, not only the last 5: none falls in between.
    dm.queue(scene({ narration: 'Scene text 11.' }), scene());
    await session.play('Act 12');
    await session.play('Act 13');
    expect(dm.calls.at(-1)?.message).toContain('Scene text 6.');

    // A page opened now gets the last 5 scenes from the Worker and loads the unfolded ones before them.
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    expect(reopened.recentScenes.map((s) => s.seq)).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
  });

  test('the end makes it a finished story that can open a new chapter', async () => {
    const dm = new RecordedDm();
    const { session, campaigns } = await playing(dm);
    dm.queue(scene({ end: true, choices: ['ignored'] }));
    await session.play(null);
    expect(session.state.phase).toBe('finished');
    expect(session.recentScenes[0]?.scene.choices).toEqual([]);
    expect((await campaigns.list())[0]?.status).toBe('finished');
    expect(await session.play('More')).toMatchObject({ ok: false });
    expect(await session.startChapter('Into the deep')).toEqual({ ok: true });
    expect(session.state).toMatchObject({
      phase: 'planning',
      chapter: 2,
      request: 'Into the deep',
    });
    expect((await campaigns.list())[0]?.status).toBe('active');
  });

  test('the fourth campaign is refused', async () => {
    const dm = new RecordedDm();
    const { campaigns } = await backend();
    const input = { deck: DECK, length: 'short' as const, request: 'r' };
    for (let n = 0; n < 3; n += 1) {
      expect(await CampaignSession.create({ dm, campaigns }, input)).not.toBeNull();
    }
    expect(await CampaignSession.create({ dm, campaigns }, input)).toBeNull();
  });
});
