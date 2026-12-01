// tools/ai/human-compare.ts: a "Submit my games" file is read, each game this tree replays is replayed, and the HeuristicAgent's
// choice from the human's view is compared with the human's at each decision. The games are short games of the hidden test decks
// (fixtures, some cards SYNTHETIC), with a CasualAgent standing in for the human.

import { gzipSync } from 'node:zlib';
import { CasualAgent, runGame } from '@commander-arena/ai';
import {
  HISTORY_GAME_FORMAT,
  type HistoryGame,
  historyFileText,
  PARSER_VERSION,
} from '@commander-arena/cards';
import { type Action, createGame, ENGINE_VERSION, type GameState } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { deckFor, preconById } from '../../apps/web/src/game/precons.ts';
import { decisionKind, incompatibility, sameAction } from './human-compare-core.ts';
import { compareText } from './human-compare-main.ts';
import { judge } from './human-compare-playout.ts';

const decks = () => [deckFor(preconById('white-knights')), deckFor(preconById('swamp-forest'))];

/** A short game of two hidden test decks, as the web app would keep it. */
async function played(): Promise<HistoryGame> {
  const run = await runGame(
    { seed: 21, decks: decks(), settings: { freeFirstMulligan: true } },
    [new CasualAgent({ seed: 1 }), new CasualAgent({ seed: 2 })],
    { maxTurns: 3, maxActions: 3000 },
  );
  return {
    format: HISTORY_GAME_FORMAT,
    engine: ENGINE_VERSION,
    parser: PARSER_VERSION,
    app: 'abc1234',
    seats: 2,
    seed: 21,
    freeMulligan: true,
    ai: 'normal',
    decks: [
      { name: 'white-knights', hidden: 'white-knights' },
      { name: 'swamp-forest', hidden: 'swamp-forest' },
    ],
    emblems: [],
    actions: run.log,
    result: run.result ?? { kind: 'draw' },
    turns: run.state.turn.number,
  };
}

const recorded = played();
const file = (games: readonly unknown[]) => gzipSync(historyFileText(games as HistoryGame[]));

describe('the comparison', () => {
  test('replays a game and reports the rate overall and by decision kind', async () => {
    const game = await recorded;
    const { text, code } = await compareText(file([game]), { playout: 0, horizon: 1, list: 5 });
    expect(code).toBe(0);
    expect(text).toMatch(/^1 games in the file\./);
    expect(text).toMatch(
      /Game 1 \(seed 21, white-knights vs swamp-forest, \d+ turns, .*build abc1234\): \d+ decisions/,
    );
    expect(text).toMatch(/Compared 1 of 1 games: \d+ human decisions/);
    for (const kind of ['main-phase priority', 'attackers', 'blockers', 'targets', 'mulligan'])
      expect(text).toContain(`| ${kind} |`);
    const mulligan = /\| mulligan \| (\d+) \|/.exec(text);
    expect(Number(mulligan?.[1])).toBeGreaterThanOrEqual(1);
  }, 120_000);

  test('a game of another build is skipped with the commit to replay it at; a damaged one is named', async () => {
    const game = await recorded;
    const other = { ...game, engine: ENGINE_VERSION + 1 };
    const { text, code } = await compareText(file([other, { format: 9 }]), {
      playout: 0,
      horizon: 1,
      list: 5,
    });
    expect(code).toBe(1);
    expect(text).toContain(`engine ${ENGINE_VERSION + 1} (this tree: ${ENGINE_VERSION})`);
    expect(text).toContain('replay it at commit abc1234');
    expect(text).toMatch(/Game 2: skipped, it is damaged: .*format 9/);
    expect(incompatibility({ ...other, app: 'dev' })).toMatch(/development build/);
    expect(incompatibility(game)).toBeNull();
  });

  test('refuses a file that is not a game history', async () => {
    const { text, code } = await compareText(gzipSync('{"kind":"other"}'), {
      playout: 0,
      horizon: 1,
      list: 5,
    });
    expect(code).toBe(1);
    expect(text).toMatch(/cannot be read/);
  });

  test('with --playout, a disagreement is played out and judged', async () => {
    const game = await recorded;
    const { text } = await compareText(file([game]), { playout: 2, horizon: 1, list: 1 });
    expect(text).toMatch(
      /Play-out: (human [\d.]+, AI [\d.]+, score gap -?[\d.]+: (human better|AI better|unclear)|a move was refused)/,
    );
  }, 300_000);
});

describe('decision kinds and equal actions', () => {
  const start = (): GameState =>
    createGame({ seed: 3, decks: decks(), settings: { freeFirstMulligan: true } }).state;

  test('the mulligan is a decision; a concession and a mana payment are not compared', () => {
    const state = start();
    const seat = state.pending?.seat ?? 0;
    expect(decisionKind(state, seat, { kind: 'keepHand' })).toBe('mulligan');
    expect(decisionKind(state, seat, { kind: 'concede' })).toBeNull();
    expect(decisionKind(state, 1 - seat, { kind: 'keepHand' })).toBeNull();
  });

  test('two actions are the same choice up to the order of a set of choices', () => {
    const a = {
      kind: 'declareAttackers',
      attacks: [
        { attacker: 1, target: { kind: 'player', seat: 1 } },
        { attacker: 2, target: { kind: 'player', seat: 1 } },
      ],
    } as unknown as Action;
    const b = {
      kind: 'declareAttackers',
      attacks: [
        { target: { seat: 1, kind: 'player' }, attacker: 2 },
        { attacker: 1, target: { kind: 'player', seat: 1 } },
      ],
    } as unknown as Action;
    expect(sameAction(a, b)).toBe(true);
    expect(sameAction(a, { kind: 'declareAttackers', attacks: [] })).toBe(false);
    expect(sameAction({ kind: 'pass' }, { kind: 'pass' })).toBe(true);
  });

  test('the verdict needs a gap beyond two standard errors', () => {
    const o = (results: number[], scores: number[]) => ({ results, scores });
    expect(judge(o([1, 1, 1], [0, 0, 0]), o([0, 0, 0], [0, 0, 0])).verdict).toBe('human better');
    expect(judge(o([0.5, 0.5], [1, 2]), o([0.5, 0.5], [5, 6])).verdict).toBe('AI better');
    expect(judge(o([0.5, 0.5], [1, 9]), o([0.5, 0.5], [5, 4])).verdict).toBe('unclear');
  });
});
