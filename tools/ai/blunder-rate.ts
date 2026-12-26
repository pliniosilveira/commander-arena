// The blunder rate: how often an agent makes a provable mistake, on fixed positions. A measure of the AI that does not
// depend on who wins a game (one draw or one mistake of either player decides that) and that no agent judges (a
// play-out by the HeuristicAgent scores a move by its own weak play).
//
//   node tools/ai/blunder-rate.ts --games 20 --seed 1
//   node tools/ai/baseline.ts --ref main
//   node tools/ai/blunder-rate.ts --games 20 --seed 1 --baseline tools/ai/.baseline
//
// --games      how many games are played to collect positions (default 10), game i with the seed `seed + i`, on the
//              precons in turn, the same deck in both seats
// --seed       the first seed (default 1)
// --baseline   a folder with the agent code of another commit (tools/ai/baseline.ts): its HeuristicAgent plays the
//              games the positions come from, and is asked every position next to the working tree's
// --positions  ask at most this many attack positions (the first ones collected)
// --plays      ask at most this many play positions (default 200; 0 skips them)
// --steps      engine steps one proof may take (default 20000); a proof that needs more is reported as undecided
// --cases      print each position where an agent made a proven blunder, with what every agent did there (default: on)
//
// The positions are the decisions "declare attackers" and "declare blockers" of those games, and the priority decisions where a play was made. Each agent is asked each position once, as a
// new agent, and three detectors read its answer (tools/ai/blunders/detectors.ts):
//   missed lethal    an attack wins the game against every block, and the agent declared one that does not
//   suicidal attack  after the agent's turn the opponents have a forced kill before its next turn, and they have none
//                    when it stays home
//   only cost        a spell, ability or land play after which the agent has lost a card, a permanent or life and
//                    nothing else in the game changed (tools/ai/blunders/self-harm.ts)
//   wasted play      a spell, ability or land play without which the turn ends the same, apart from what it cost
//                    (tools/ai/blunders/wasted-play.ts)
//   fatal block      the agent's blocks lose the game in this combat, and another declaration of blocks survives it
//                    (tools/ai/blunders/fatal-block.ts)
//   dominated block  another declaration of blocks ends the turn the same, except that the agent keeps more
//                    (tools/ai/blunders/dominated-block.ts)
//   lost for nothing an attacker is removed by blockers with nothing else to block, and the combat ends as if it had
//                    stayed home (tools/ai/blunders/wasted.ts)
// All are proven by playing the combat through the engine, on the board as it stands (no spell or ability by anyone),
// so a number here is a count of proven mistakes, not an estimate. Without --baseline the working tree's agent plays
// the games and is the only column. The run is deterministic: the same arguments give the same report.

import '../corpus/register.ts';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { Agent } from '@commander-arena/ai';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '10' },
    seed: { type: 'string', default: '1' },
    baseline: { type: 'string' },
    positions: { type: 'string' },
    plays: { type: 'string', default: '200' },
    steps: { type: 'string' },
    cases: { type: 'boolean', default: true },
  },
});

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const whole = (text: string | undefined, name: string, min: number): number | undefined => {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isInteger(value) || value < min) fail(`--${name} must be a whole number >= ${min}`);
  return value;
};
const games = whole(values.games, 'games', 1) as number;
const seed = whole(values.seed, 'seed', 0) as number;
const most = whole(values.positions, 'positions', 1);
const mostPlays = whole(values.plays, 'plays', 0) as number;
const steps = whole(values.steps, 'steps', 1);

const { HeuristicAgent } = await import('@commander-arena/ai');
const { loadPreconDecks, mirrorPairs } = await import('./precons.ts');
const {
  collectPositions,
  formatCases,
  formatBlockCases,
  formatBlocks,
  formatPlayCases,
  formatPlays,
  formatRates,
  judge,
  judgeBlock,
  judgePlay,
} = await import('./blunders/rate.ts');
type AgentFactory = import('./blunders/rate.ts').AgentFactory;
type Row = import('./blunders/rate.ts').Row;
type PlayRow = import('./blunders/rate.ts').PlayRow;
type BlockRow = import('./blunders/rate.ts').BlockRow;

/** The HeuristicAgent of a folder that holds a copy of `packages/ai/src`. */
async function agentOf(folder: string): Promise<AgentFactory> {
  const url = pathToFileURL(join(resolve(folder), 'index.ts')).href;
  let mod: { HeuristicAgent?: new (options: { seed: number }) => Agent };
  try {
    mod = await import(url);
  } catch (error) {
    return fail(`cannot load the agent code of ${folder}: ${String(error)}`);
  }
  const Heuristic = mod.HeuristicAgent;
  if (Heuristic === undefined) return fail(`${folder} has no HeuristicAgent`);
  return { label: 'baseline', create: (s) => new Heuristic({ seed: s }) };
}

const tree: AgentFactory = { label: 'this tree', create: (s) => new HeuristicAgent({ seed: s }) };
const baseline = values.baseline === undefined ? undefined : await agentOf(values.baseline);
const agents = baseline === undefined ? [tree] : [tree, baseline];

const loaded = await loadPreconDecks();
for (const problem of loaded.problems) process.stderr.write(`${problem}\n`);
if (loaded.decks.length === 0) fail('no precon can be played');

const collected = await collectPositions({
  decks: mirrorPairs(loaded.decks),
  player: baseline ?? tree,
  games,
  seed,
  onGame: (game, count) => process.stderr.write(`game ${game + 1}/${games}: ${count} positions\n`),
});
const attacks = collected.filter((p) => p.kind === 'attack');
const positions = most === undefined ? attacks : attacks.slice(0, most);
const plays = collected.filter((p) => p.kind === 'play').slice(0, mostPlays);

const rowsByAgent: Row[][] = agents.map(() => []);
for (const [i, position] of positions.entries()) {
  for (const [a, agent] of agents.entries()) {
    rowsByAgent[a]?.push(await judge(position, agent, steps));
  }
  if ((i + 1) % 25 === 0) process.stderr.write(`judged ${i + 1}/${positions.length}\n`);
}

const blocks = collected.filter((p) => p.kind === 'block');
const blockRows: BlockRow[][] = agents.map(() => []);
for (const [i, position] of blocks.entries()) {
  for (const [a, agent] of agents.entries()) {
    blockRows[a]?.push(await judgeBlock(position, agent, steps));
  }
  if ((i + 1) % 25 === 0) process.stderr.write(`judged blocks ${i + 1}/${blocks.length}\n`);
}

const playRows: PlayRow[][] = agents.map(() => []);
for (const [i, position] of plays.entries()) {
  for (const [a, agent] of agents.entries()) {
    playRows[a]?.push(await judgePlay(position, agent, steps));
  }
  if ((i + 1) % 25 === 0) process.stderr.write(`judged plays ${i + 1}/${plays.length}\n`);
}

const labels = agents.map((a) => a.label);
process.stdout.write(
  `Blunder rate on ${positions.length} attack positions, ${blocks.length} block positions and ${plays.length} play positions (${games} games from seed ${seed}, played by ${(baseline ?? tree).label})\n\n`,
);
process.stdout.write(`${formatRates(labels, rowsByAgent)}\n`);
if (blocks.length > 0) process.stdout.write(`${formatBlocks(labels, blockRows)}\n`);
if (plays.length > 0) process.stdout.write(`${formatPlays(labels, playRows)}\n`);
if (values.cases) {
  const cases = formatCases(labels, positions, rowsByAgent);
  if (cases !== '') process.stdout.write(`\n${cases}\n`);
  const blockCases = formatBlockCases(labels, blocks, blockRows);
  if (blockCases !== '') process.stdout.write(`\n${blockCases}\n`);
  const playCases = formatPlayCases(labels, plays, playRows);
  if (playCases !== '') process.stdout.write(`\n${playCases}\n`);
}
