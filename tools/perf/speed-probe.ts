// One process of the speed check (`speed-check.ts`): it loads the engine, the card parser and the precons of the checkout at `--root`, so
// the same script can play the same games on two versions of the code.
//
//   record:  plays seeded games on real precons with the casual agent, and writes every action with a mark of the state after it.
//   follow:  replays those actions, and prints for each game how many steps give the same marks. Versions may play differently.
//   measure: replays the steps that all versions share, and prints the milliseconds each operation took over all the games.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { Action, DeckConfig, GameState, SeatId } from '@commander-arena/engine';

export interface RecordedGame {
  readonly seed: number;
  /** The ids of the precons, one for each seat. */
  readonly decks: readonly string[];
  readonly steps: readonly {
    readonly seat: SeatId;
    readonly action: Action;
    readonly mark: string;
  }[];
}
/** Milliseconds by operation. */
export type Times = Record<string, number>;

/** The precons of each recorded game, by id: named here, so that a new precon does not change the games. */
const GAMES: readonly (readonly string[])[] = [
  ['elven-empire-kaldheim-commander', 'dragons'],
  ['endless-punishment-duskmourn-house-of-horror-commander', 'artifacts'],
  [
    'angels',
    'dinosaurs',
    'draconic-rage-forgotten-realms-commander',
    'goblin-storm-secret-lair-commander',
  ],
  [
    'enduring-enchantments-commander-masters',
    'first-flight-starter-commander-decks',
    'grave-danger-starter-commander-decks',
    'land-s-wrath-zendikar-rising-commander',
  ],
];
/** Long enough for big boards: about half of the time goes to them. */
const MAX_TURNS = 40;
/**
 * Boards of this many permanents are timed apart. Slow code often costs more with each permanent, and over a whole game the many small
 * boards hide it: the slowdown of December 2026 was 28% over a game and more than twice as slow at 40 permanents.
 */
const BIG_BOARD = 32;
/** Replays inside one process: the first warms the JIT up and is not counted. */
const PASSES = 4;

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    mode: { type: 'string' },
    games: { type: 'string' },
    /** For `measure`: the steps of each game to replay, comma separated. */
    steps: { type: 'string' },
  },
});
const { root, mode, games: file } = values;
if (root === undefined || file === undefined) throw new Error('Pass --root and --games.');

const load = (path: string) => import(pathToFileURL(resolve(root, path)).href);
await load('tools/corpus/register.ts');
const { applyAction, createGame, getLegalActions, getView } = (await load(
  'packages/engine/src/index.ts',
)) as typeof import('@commander-arena/engine');
const { buildDeck, readSnapshots } = (await load(
  'tools/ai/precons.ts',
)) as typeof import('../ai/precons.ts');
const { snapshots } = readSnapshots();

/** What two versions must agree on to be playing the same game. */
const markOf = (s: GameState): string =>
  JSON.stringify([
    s.turn.number,
    s.turn.step,
    s.pending?.kind ?? null,
    s.pending?.seat ?? null,
    s.battlefield.length,
    s.stack.length,
    s.seats.map((p) => p.life),
  ]);

const built = new Map<string, DeckConfig | null>();
/** The deck of a precon as this version reads it, or null when it has none that can be played. */
async function deckOf(id: string): Promise<DeckConfig | null> {
  const known = built.get(id);
  if (known !== undefined) return known;
  const snapshot = snapshots.find((s) => s.id === id);
  const result = snapshot === undefined ? null : await buildDeck(snapshot);
  const deck = result?.ok ? result.deck : null;
  built.set(id, deck);
  return deck;
}

/** The first state of a recorded game, or null when this version cannot play one of its precons. */
async function startOf(game: Pick<RecordedGame, 'seed' | 'decks'>): Promise<GameState | null> {
  const decks: DeckConfig[] = [];
  for (const id of game.decks) {
    const deck = await deckOf(id);
    if (deck === null) return null;
    decks.push(deck);
  }
  return createGame({ seed: game.seed, decks }).state;
}

const readGames = () => JSON.parse(readFileSync(file, 'utf8')) as RecordedGame[];

async function record(): Promise<void> {
  const { AGENT_FACTORIES, runGame } = (await load(
    'packages/ai/src/index.ts',
  )) as typeof import('@commander-arena/ai');
  const recorded: RecordedGame[] = [];
  for (const [i, ids] of GAMES.entries()) {
    const seed = 100 + i;
    const start = await startOf({ seed, decks: ids });
    if (start === null) throw new Error(`A precon of the speed check cannot be played: ${ids}`);
    const decks = (await Promise.all(ids.map(deckOf))) as DeckConfig[];
    const agents = ids.map((_, k) => AGENT_FACTORIES.casual.create(10 * seed + k));
    const run = await runGame({ seed, decks }, agents, { maxTurns: MAX_TURNS, maxActions: 20_000 });
    let state = start;
    const steps = run.log.map(({ seat, action }) => {
      const applied = applyAction(state, seat, action);
      if (!applied.ok) throw new Error(`The recorded game does not replay: ${applied.error}`);
      state = applied.state;
      return { seat, action, mark: markOf(state) };
    });
    recorded.push({ seed, decks: ids, steps });
  }
  writeFileSync(file as string, JSON.stringify(recorded));
}

async function follow(game: RecordedGame): Promise<number> {
  let state = await startOf(game);
  if (state === null) return 0;
  for (const [i, step] of game.steps.entries()) {
    try {
      const applied = applyAction(state, step.seat, step.action);
      if (!applied.ok || markOf(applied.state) !== step.mark) return i;
      state = applied.state;
    } catch {
      return i;
    }
  }
  return game.steps.length;
}

async function measure(games: readonly RecordedGame[], limits: readonly number[]): Promise<Times> {
  const passes: Times[] = [];
  for (let pass = 0; pass < PASSES; pass++) {
    const total: Times = {};
    const timed = <T>(operation: string, f: () => T): T => {
      const start = performance.now();
      const result = f();
      total[operation] = (total[operation] ?? 0) + performance.now() - start;
      return result;
    };
    for (const [g, game] of games.entries()) {
      const start = await startOf(game);
      if (start === null) continue;
      let state: GameState = start;
      for (const step of game.steps.slice(0, limits[g])) {
        const before: GameState = state;
        const board = state.battlefield.length >= BIG_BOARD ? 'big boards' : 'small boards';
        const applied = timed(`Apply an action, ${board}`, () =>
          applyAction(before, step.seat, step.action),
        );
        if (!applied.ok) throw new Error(`replay rejected: ${applied.error}`);
        const after = applied.state;
        const seat = after.pending?.seat ?? step.seat;
        timed(`Build the view of a new state, ${board}`, () => getView(after, seat));
        timed(`Build the same view again, ${board}`, () => getView(after, seat));
        timed('List the legal actions', () => getLegalActions(after, seat));
        state = after;
      }
    }
    if (pass > 0) passes.push(total);
  }
  return Object.fromEntries(
    Object.keys(passes[0] ?? {}).map((operation) => {
      const sorted = passes.map((p) => p[operation] ?? 0).sort((a, b) => a - b);
      return [operation, sorted[Math.floor(sorted.length / 2)] ?? 0];
    }),
  );
}

if (mode === 'record') await record();
else if (mode === 'follow') {
  process.stdout.write(JSON.stringify(await Promise.all(readGames().map(follow))));
} else if (mode === 'measure') {
  const limits = (values.steps ?? '').split(',').map(Number);
  process.stdout.write(JSON.stringify(await measure(readGames(), limits)));
} else throw new Error('Pass --mode record, follow or measure.');
