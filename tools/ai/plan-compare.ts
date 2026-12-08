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
// --out        also write everything (positions with their summaries, plans, outcomes) as JSON: for a routing rule, and for the
//              blind review of the plans (tools/ai/plan-review.ts)
//
// The API key is read from the environment variable ANTHROPIC_API_KEY only; it is never an argument, never printed, never written.
// Calls cost money: about one cent a position for Sonnet (the report gives the exact cost). The play-outs take most of the time.
// How a plan is judged, and what the play-out leaves out, is in tools/ai/plan-compare-core.ts.

import '../corpus/register.ts';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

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

const { spread, summaryOf } = await import('./plan-compare-core.ts');
const { fileCandidates, selfPlayCandidates } = await import('./plan-compare-positions.ts');
const { comparePositions, compareText, OFFLINE } = await import('./plan-compare-report.ts');
const { armSpec, claudeArm, roughCost } = await import('./plan-compare-claude.ts');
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

const candidates = await (values.file === undefined
  ? selfPlayCandidates(games, seed, progress)
  : fileCandidates(values.file, progress)
).catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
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
    JSON.stringify(
      {
        arms: armNames,
        samples,
        horizon,
        // Each position's summary as the planner got it, for tools/ai/plan-review.ts.
        positions: results.map((r, i) => {
          const p = positions[i];
          return p === undefined ? r : { ...r, summary: summaryOf(p) };
        }),
      },
      null,
      1,
    ),
  );
  progress(`written: ${path.resolve(values.out)}`);
}
