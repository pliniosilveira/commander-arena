// Compares planner setups of the Claude opponent on the same positions: is a cheaper model's turn plan as good as the planner's, and
// is either better than the offline AI's own turn? Evidence for routing turns to a cheaper model, and for whether Claude plays well.
//
//   node tools/ai/plan-compare.ts --selfplay 4 --positions 20 --dry-run
//   ANTHROPIC_API_KEY=... node tools/ai/plan-compare.ts --selfplay 4 --positions 20 --arms sonnet,haiku,offline --out compare.json
//   ANTHROPIC_API_KEY=... node tools/ai/plan-compare.ts --file commander-arena-games.json.gz --arms sonnet,offline
//   ANTHROPIC_API_KEY=... node tools/ai/plan-compare.ts --selfplay 8 --positions 60 --arms sonnet,sonnet@medium,sonnet+profile,opus,haiku,offline --timeout-scale 2 --out eval.json
//
// --selfplay   how many games two HeuristicAgents play on the precons to take positions from (default 4; free, no call)
// --file       take the positions from the AI seats of a "Share my games" file instead (games of another engine or parser are skipped)
// --positions  how many positions to compare, spread evenly over the games (default 20)
// --seed       the seed of the self-play games and of their decks (default 1)
// --arms       what to compare, the first being the reference: sonnet, haiku, opus (that model as the planner, called as the game calls
//              it: same prompts, same effort, one call a position) and offline (the HeuristicAgent, no call). Default sonnet,haiku,offline.
//              A Claude arm may add a thinking effort, @low, @medium or @high (the app uses low), and +profile for the opponents'
//              deck profiles in the prompt: sonnet@medium, opus@low, sonnet+profile (tools/ai/claude-setup-spec.ts)
// --timeout-scale  multiply the app's time limit of a call by this (default 1); a call past its limit counts as failed, as in the app
// --samples    copies of a position each plan is played on (default 6)
// --turns      turns played after the position (default 2)
// --dry-run    list the positions and a rough cost of the calls; no call goes out
// --out        also write everything (positions, plans, outcomes) as JSON, to look for a routing rule
//
// The API key is read from the environment variable ANTHROPIC_API_KEY only; it is never an argument, never printed, never written.
// Calls cost money: about one cent a position for Sonnet (the report gives the exact cost). The play-outs take most of the time.
// How a plan is judged, and what the play-out leaves out, is in tools/ai/plan-compare-core.ts.

import '../corpus/register.ts';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { DeckConfig } from '@commander-arena/engine';

const { values } = parseArgs({
  options: {
    selfplay: { type: 'string', default: '4' },
    file: { type: 'string' },
    positions: { type: 'string', default: '20' },
    seed: { type: 'string', default: '1' },
    arms: { type: 'string', default: 'sonnet,haiku,offline' },
    samples: { type: 'string', default: '6' },
    turns: { type: 'string', default: '2' },
    'timeout-scale': { type: 'string', default: '1' },
    'dry-run': { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const progress = (message: string) => process.stderr.write(`${message}\n`);
const whole = (name: string, text: string, min: number): number => {
  const n = Number(text);
  if (!Number.isInteger(n) || n < min) fail(`--${name} must be a whole number of at least ${min}`);
  return n;
};
const games = whole('selfplay', values.selfplay, 1);
const wanted = whole('positions', values.positions, 1);
const seed = whole('seed', values.seed, 0);
const samples = whole('samples', values.samples, 2);
const horizon = whole('turns', values.turns, 1);
const timeoutScale = Number(values['timeout-scale']);
if (!Number.isFinite(timeoutScale) || timeoutScale < 1)
  fail('--timeout-scale must be a number of at least 1');

const { incompatibility, messageOf, readHistoryFile } = await import('./human-compare-core.ts');
const { recordedPositions, selfPlayPositions, spread, summaryOf } = await import(
  './plan-compare-core.ts'
);
const { comparePositions, compareText, OFFLINE } = await import('./plan-compare-report.ts');
const { armSpec, claudeArm, roughCost } = await import('./plan-compare-claude.ts');
type Position = Awaited<ReturnType<typeof selfPlayPositions>>[number];
type Arm = typeof OFFLINE;

const armNames = values.arms.split(',').map((a) => a.trim());
for (const a of armNames) {
  if (a === 'offline') continue;
  try {
    armSpec(a);
  } catch (error) {
    fail(`${error instanceof Error ? error.message : String(error)}; or offline`);
  }
}
if (new Set(armNames).size !== armNames.length) fail('--arms names an arm twice');
if (armNames.length < 2) fail('--arms needs at least two arms; the first is the reference');
const calling = armNames.filter((a) => a !== 'offline');
const apiKey = process.env.ANTHROPIC_API_KEY?.trim() ?? '';
if (!values['dry-run'] && calling.length > 0 && apiKey === '') {
  fail(
    'The arms that call Claude need your API key in the environment variable ANTHROPIC_API_KEY. Use --dry-run to list the positions and a rough cost without a call.',
  );
}

/** The positions of `games` self-play games, each on two different precons chosen from the seed. */
async function fromSelfPlay(): Promise<Position[]> {
  const { buildDeck, readSnapshots } = await import('./precons.ts');
  const { snapshots } = readSnapshots();
  if (snapshots.length < 2) fail('self-play needs at least two precon snapshots');
  const deckAt = async (start: number): Promise<{ name: string; deck: DeckConfig }> => {
    for (let k = 0; k < snapshots.length; k += 1) {
      const snapshot = snapshots[(start + k) % snapshots.length];
      if (snapshot === undefined) continue;
      const built = await buildDeck(snapshot);
      if (built.ok) return { name: snapshot.name, deck: built.deck };
    }
    return fail('no precon can be played');
  };
  const all: Position[] = [];
  for (let g = 0; g < games; g += 1) {
    const first = (seed * 7 + g * 13) % snapshots.length;
    const a = await deckAt(first);
    const b = await deckAt(first + 1 + ((seed + g * 5) % (snapshots.length - 1)));
    progress(`self-play game ${g + 1}/${games}: ${a.name} against ${b.name}`);
    all.push(
      ...(await selfPlayPositions(
        [a.deck, b.deck],
        seed * 1000 + g,
        `self-play ${g + 1} (${a.name} against ${b.name})`,
      )),
    );
  }
  return all;
}

async function fromFile(file: string): Promise<Position[]> {
  const parsed = readHistoryFile(new Uint8Array(await readFile(path.resolve(file))));
  const all: Position[] = [];
  for (const [i, entry] of parsed.entries()) {
    const n = i + 1;
    if (!entry.ok) {
      progress(`game ${n}: skipped, it is damaged: ${entry.reason}`);
      continue;
    }
    const skip = incompatibility(entry.game);
    if (skip !== null) {
      progress(`game ${n}: skipped, ${skip}`);
      continue;
    }
    try {
      all.push(...(await recordedPositions(entry.game, `game ${n} (seed ${entry.game.seed})`)));
    } catch (error) {
      progress(`game ${n}: does not replay: ${messageOf(error)}`);
    }
  }
  return all;
}

const candidates = values.file === undefined ? await fromSelfPlay() : await fromFile(values.file);
const positions = spread(candidates, wanted);
if (positions.length === 0) fail('no position to compare');
progress(`${positions.length} positions of ${candidates.length} plan moments`);

if (values['dry-run']) {
  const lines = positions.map((p, i) => `${i + 1}. ${p.label}`);
  for (const a of calling) {
    const cost = positions.reduce((n, p) => n + roughCost(a, summaryOf(p)), 0);
    lines.push(
      `${a}: about $${cost.toFixed(2)} for ${positions.length} calls (rough: 3.5 characters a token, nothing from the prompt cache)`,
    );
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(0);
}

const arms: Arm[] = armNames.map((a) =>
  a === 'offline' ? OFFLINE : claudeArm(a, apiKey, undefined, timeoutScale),
);
const results = await comparePositions(positions, arms, { samples, horizon, progress });
process.stdout.write(`${compareText(results, armNames, { samples, horizon })}\n`);
if (values.out !== undefined) {
  await writeFile(
    path.resolve(values.out),
    JSON.stringify({ arms: armNames, samples, horizon, positions: results }, null, 1),
  );
  progress(`written: ${path.resolve(values.out)}`);
}
