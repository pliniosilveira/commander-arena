// The battles of the campaign mode (issue 1175): the enemy deck built once and kept, an ordinary battle fought once, a boss fought
// again, the aftermath told from what the game came to, the game-over screen's result and the store's way back to the story.
// SYNTHETIC: every reply, name, deck and story here is made up; no card name is a real card's.
import type { GameView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { battleReport } from '../src/campaign/prompt';
import type { BattleResult, BattleSpec } from '../src/campaign/schema';
import { CampaignSession, type EnemyDeckResult } from '../src/campaign/session';
import { awaitsBossChoice, UNFINISHED_BATTLE } from '../src/campaign/world';
import { GameHost } from '../src/game/host';
import type { LogEntry } from '../src/game/protocol';
import { createAppStore } from '../src/store';
import { battleMoments, battleResultOf, LEFT_BATTLE } from '../src/ui/screens/game-over-model';
import { playing, RecordedDm, scene } from './campaign-fakes';

const ENEMY = {
  name: 'Raiders of the Deep',
  text: 'Commander:\n1 Synthetic Raider\n\nDeck:\n99 Island',
};

const result = (outcome: BattleResult['outcome'], extra: Partial<BattleResult> = {}) => ({
  outcome,
  reason: outcome === 'lose' ? 'Your life total reached 0.' : null,
  turn: 8,
  playerLife: outcome === 'lose' ? 0 : 14,
  enemyLife: outcome === 'lose' ? 12 : 0,
  claude: false,
  moments: [],
  ...extra,
});

/** A builder that hands out the same enemy deck, at 30 cents a deck, and counts what it was asked. */
function builder(answer: EnemyDeckResult = { ok: true, ...ENEMY, costUsd: 0.3 }) {
  const asked: BattleSpec[] = [];
  const enemyDecks = async (spec: BattleSpec, onProgress?: (line: string) => void) => {
    asked.push(spec);
    onProgress?.('Searching cards: sea raiders');
    return answer;
  };
  return { asked, enemyDecks };
}

/** A session whose last scene started `battle`. */
async function atBattle(boss: boolean, decks = builder()) {
  const dm = new RecordedDm();
  const run = await playing(dm, { enemyDecks: decks.enemyDecks });
  const battle = { title: 'Ambush', boss, enemy: 'Sea raiders.', commander: null, storyCards: [] };
  dm.queue(scene({ battle }));
  expect(await run.session.play(null)).toEqual({ ok: true });
  return { ...run, dm, decks, battle };
}

describe('a game left without a result', () => {
  test('a reload during an ordinary battle counts as a loss, so the battle cannot be fought again', async () => {
    const { session, campaigns, dm } = await atBattle(false);
    await session.prepareBattle();
    expect(await session.startBattle(false)).toEqual({ ok: true });
    expect(session.state.pending?.fighting).toEqual({ claude: false });

    // The page reloads: the game is gone, and the campaign is opened again.
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    expect(await reopened.settleUnfinished()).toEqual({ ok: true });
    expect(reopened.state.pending?.result).toEqual({
      outcome: 'lose',
      reason: UNFINISHED_BATTLE,
      turn: null,
      playerLife: null,
      enemyLife: null,
      claude: false,
      moments: [],
    });
    expect(reopened.state.pending?.fighting).toBeNull();
    expect(await reopened.settleUnfinished()).toBeNull();
    expect(await reopened.startBattle(false)).toEqual({
      ok: false,
      problem: 'This battle was already fought.',
    });

    dm.queue(scene());
    expect(await reopened.tellAftermath()).toEqual({ ok: true });
    const call = JSON.stringify(dm.calls.at(-1));
    expect(call).toContain('The player lost: the game did not finish.');
    expect(call).not.toContain('chose to go on');
    expect(reopened.recentScenes.at(-1)?.scene.input).toBe('Lost "Ambush", the game unfinished');
  });

  test('a boss left that way can be fought again, and a result clears the mark', async () => {
    const { session, campaigns, dm } = await atBattle(true);
    await session.prepareBattle();
    expect(await session.startBattle(true)).toEqual({ ok: true });
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    await reopened.settleUnfinished();
    expect(reopened.state.pending?.result?.claude).toBe(true);
    expect(awaitsBossChoice(reopened.state.pending)).toBe(true);
    expect(await reopened.startBattle(false)).toEqual({ ok: true });
    expect(await reopened.recordResult(result('win'))).toEqual({ ok: true });
    expect(reopened.state.pending?.fighting).toBeNull();
    expect(reopened.state.pending?.losses).toBe(1);
  });

  test('a battle does not start before its deck is built or while a quest card waits', async () => {
    const { session } = await atBattle(false);
    expect(await session.startBattle(false)).toEqual({
      ok: false,
      problem: 'The battle is not ready yet.',
    });
  });
});

describe('the enemy deck', () => {
  test('is built once from the spec and saved with its cost: a boss fought again meets the same deck', async () => {
    const { session, campaigns, decks, battle } = await atBattle(true);
    const before = session.costCents;
    const progress: string[] = [];
    expect(await session.prepareBattle((line) => progress.push(line))).toEqual({ ok: true });
    expect(await session.prepareBattle()).toEqual({ ok: true });
    expect(decks.asked).toEqual([battle]);
    expect(progress).toEqual(['Searching cards: sea raiders']);
    expect(session.state.pending?.deck).toEqual(ENEMY);
    expect(session.costCents).toBe(before + 30);
    const reopened = await CampaignSession.open({ dm: new RecordedDm(), campaigns }, session.id);
    expect(reopened.state.pending?.deck).toEqual(ENEMY);
  });

  test('a failed build saves nothing and can be tried again', async () => {
    const failing = builder({
      ok: false,
      problem: 'Claude did not finish the deck.',
      costUsd: 0.1,
    });
    const { session } = await atBattle(false, failing);
    expect(await session.prepareBattle()).toEqual({
      ok: false,
      problem: 'Claude did not finish the deck.',
    });
    expect(session.state.pending?.deck).toBeNull();
  });

  test('without a builder the battle cannot be prepared', async () => {
    const dm = new RecordedDm();
    const { session } = await playing(dm);
    dm.queue(
      scene({
        battle: { title: 'Ambush', boss: false, enemy: 'x', commander: null, storyCards: [] },
      }),
    );
    await session.play(null);
    expect(await session.prepareBattle()).toMatchObject({ ok: false });
  });
});

describe('a battle and its aftermath', () => {
  test('an ordinary battle is fought once; the DM tells the aftermath from its report, and the story goes on', async () => {
    const { session, dm } = await atBattle(false);
    // Not before the deck exists.
    expect(await session.recordResult(result('win'))).toMatchObject({ ok: false });
    await session.prepareBattle();
    expect(await session.recordResult(result('lose'))).toEqual({ ok: true });
    expect(awaitsBossChoice(session.state.pending)).toBe(false);
    // Its first result stands.
    expect(await session.recordResult(result('win'))).toEqual({ ok: true });
    expect(session.state.pending?.result?.outcome).toBe('lose');

    dm.queue(scene({ narration: 'You wake on the beach, your purse gone.' }));
    expect(await session.tellAftermath()).toEqual({ ok: true });
    const call = dm.calls.at(-1);
    expect(call?.message).toContain('Battle report:');
    expect(call?.message).toContain('The player lost on turn 8.');
    expect(call?.message).toContain(
      'How it ended, as the game told the player: "Your life total reached 0."',
    );
    expect(call?.message).toContain('Write the scene right after the battle, from its report.');
    expect(call?.message).not.toContain('The player: ');
    expect(session.state.pending).toBeNull();
    expect(session.recentScenes.at(-1)?.scene).toMatchObject({
      input: 'Lost "Ambush" on turn 8',
      narration: 'You wake on the beach, your purse gone.',
    });
    dm.queue(scene());
    expect(await session.play('Look for the raiders')).toEqual({ ok: true });
  });

  test('a boss that beats the player can be fought again; each loss is counted and Claude’s cost is added', async () => {
    const { session, dm } = await atBattle(true);
    await session.prepareBattle();
    const before = session.costCents;
    await session.recordResult(result('lose', { claude: true }), 0.42);
    expect(awaitsBossChoice(session.state.pending)).toBe(true);
    await session.recordResult(result('lose'));
    expect(session.state.pending?.losses).toBe(2);
    expect(session.costCents).toBe(before + 42);
    await session.recordResult(result('win', { turn: 11 }));
    expect(awaitsBossChoice(session.state.pending)).toBe(false);
    dm.queue(scene());
    await session.tellAftermath();
    expect(dm.calls.at(-1)?.message).toContain('The player won after losing 2 times.');
  });

  test('after a boss defeat the player may go on without winning, and the DM is told so', async () => {
    const { session, dm } = await atBattle(true);
    await session.prepareBattle();
    await session.recordResult(result('lose', { claude: true }));
    dm.queue(scene());
    expect(await session.tellAftermath()).toEqual({ ok: true });
    const message = dm.calls.at(-1)?.message ?? '';
    expect(message).toContain('Claude played the enemy.');
    expect(message).toContain('lost this battle once and chose to go on without winning it');
  });

  test('a failed aftermath keeps the result, so it can be told again', async () => {
    const { session, dm } = await atBattle(false);
    await session.prepareBattle();
    await session.recordResult(result('draw'));
    dm.queue(new Error('network down'));
    expect(await session.tellAftermath()).toMatchObject({ ok: false });
    expect(session.state.pending?.result?.outcome).toBe('draw');
    dm.queue(scene());
    expect(await session.tellAftermath()).toEqual({ ok: true });
  });

  test('the report says what happened and nothing else', () => {
    const report = battleReport({
      spec: {
        title: 'Ambush',
        boss: false,
        enemy: 'Sea raiders.',
        commander: null,
        storyCards: [],
      },
      scene: 3,
      deck: ENEMY,
      result: result('win'),
      losses: 0,
      fighting: null,
    });
    expect(report).toBe(
      'Battle: Ambush. The enemy: Sea raiders.\nThe player won on turn 8. Life at the end: the player 14, the enemy 0. (To picture how close or long the fight was; never write turns or life totals into the story.)',
    );
  });

  test('the report lists the moments of the game, for the DM to use only where they fit', () => {
    const report = battleReport({
      spec: {
        title: 'Ambush',
        boss: false,
        enemy: 'Sea raiders.',
        commander: null,
        storyCards: [],
      },
      scene: 3,
      deck: ENEMY,
      result: result('win', { moments: ['You cast Bolt.', 'Sea Raider dies.'] }),
      losses: 0,
      fighting: null,
    });
    expect(report).toContain('only where they fit; never bend the story to fit them');
    expect(report).toContain('\n- You cast Bolt.\n- Sea Raider dies.');
  });
});

describe('the moments of a game', () => {
  const entry = (text: string, level: 'major' | 'detail' = 'major'): LogEntry => ({
    id: 0,
    turn: 1,
    seat: 0,
    level,
    text,
    objects: [],
    rule: null,
  });

  test('keep spells cast, attacks and deaths, without lands, life, empty attacks or bracketed numbers', () => {
    const log = [
      entry('You play Island.'),
      entry('You cast Bolt (commander tax 2), kicked.'),
      entry('The opponent loses 3 life.'),
      entry('You attack with Dash Raider (#1).'),
      entry('The opponent attacks with nothing.'),
      entry('Dash Raider dies.'),
      entry('You cast Bolt.', 'detail'),
    ];
    expect(battleMoments(log)).toEqual([
      'You cast Bolt, kicked.',
      'You attack with Dash Raider.',
      'Dash Raider dies.',
    ]);
  });

  test('a long game keeps at most 12, spread from its first moment to its last', () => {
    const log = Array.from({ length: 40 }, (_, i) => entry(`Raider ${i} dies.`));
    const moments = battleMoments(log);
    expect(moments).toHaveLength(12);
    expect(moments[0]).toBe('Raider 0 dies.');
    expect(moments.at(-1)).toBe('Raider 39 dies.');
  });
});

describe('the game and the way back', () => {
  const view = (extra: object) =>
    ({
      viewer: 0,
      turn: 9,
      seats: [{ life: 17 }, { life: 0 }],
      result: { kind: 'win', winner: 0, reasons: [] },
      ...extra,
    }) as unknown as GameView;

  test('the game-over screen reads the result: outcome, turn and both life totals', () => {
    expect(battleResultOf(view({}), [], true)).toMatchObject({
      outcome: 'win',
      turn: 9,
      playerLife: 17,
      enemyLife: 0,
      claude: true,
    });
    expect(battleResultOf(view({ result: null }), [], false)).toBeNull();
    expect(battleResultOf(view({ result: { kind: 'draw' } }), [], false)?.outcome).toBe('draw');
    // Leaving before the end is a loss: an ordinary battle cannot be started again that way.
    expect(battleResultOf(view({ result: null }), [], false, true)).toMatchObject({
      outcome: 'lose',
      reason: LEFT_BATTLE,
      turn: 9,
    });
  });

  test('the store takes an ended battle back to the campaign screen, once; leaving by the menu drops it', () => {
    const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
    const battle = { campaignId: 'c1', title: 'Ambush', boss: false };
    store.setState({ battle, screen: 'table' });
    store.getState().finishBattle(result('win'), 0.1);
    expect(store.getState()).toMatchObject({ screen: 'campaign', battle: null });
    expect(store.getState().takeBattleOver()).toEqual({
      campaignId: 'c1',
      result: result('win'),
      costUsd: 0.1,
    });
    expect(store.getState().takeBattleOver()).toBeNull();

    store.setState({ battle, screen: 'table' });
    store.getState().backToMenu();
    expect(store.getState()).toMatchObject({ screen: 'menu', battle: null, battleOver: null });
  });
});
