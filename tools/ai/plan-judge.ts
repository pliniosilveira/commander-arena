// A Claude judge for the plans of a plan-compare run (issue 846): the pairs of the blind review (tools/ai/plan-review.ts), in the
// same order, judged blind by one or more models, each pair in both orders; a verdict stands when every call agrees. The judge writes
// its reasons, so a person checks them on the review page (--judgments) instead of working out each turn. How the judge reads a
// pair, and its known biases, are in tools/ai/plan-judge-core.ts.
//
//   node tools/ai/plan-judge.ts --eval eval.json --pairs 30 --dry-run
//   ANTHROPIC_API_KEY=... node tools/ai/plan-judge.ts --eval eval.json --pairs 30 --judges opus@high,sonnet@high --out plan-judgments.json
//   node tools/ai/plan-review.ts --eval eval.json --judgments plan-judgments.json --out plan-review.html
//
// --eval       the plan-compare --out file (an older one also needs --selfplay/--file, --positions and --seed of its run)
// --pairs      how many pairs, from the start of the review's order (default 30)
// --judges     the judges: opus, sonnet, haiku, optionally @low|@medium|@high (default opus@high,sonnet@high)
// --max-cost   the spending cap in dollars: no pair starts that would probably pass it (default 10)
// --parallel   pairs judged at once (default 2)
// --dry-run    list the pairs and a rough cost; no call goes out
// --out        the judgments file (default plan-judgments.json), rewritten after every pair
//
// The API key is read from ANTHROPIC_API_KEY only; it is never an argument, never printed, never written.

import '../corpus/register.ts';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    eval: { type: 'string' },
    selfplay: { type: 'string' },
    file: { type: 'string' },
    positions: { type: 'string' },
    seed: { type: 'string', default: '1' },
    pairs: { type: 'string', default: '30' },
    judges: { type: 'string', default: 'opus@high,sonnet@high' },
    'max-cost': { type: 'string', default: '10' },
    parallel: { type: 'string', default: '2' },
    'dry-run': { type: 'boolean', default: false },
    out: { type: 'string', default: 'plan-judgments.json' },
  },
});

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const progress = (message: string) => process.stderr.write(`${message}\n`);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const whole = (name: string, text: string, min: number): number => {
  const n = Number(text);
  if (!Number.isInteger(n) || n < min) fail(`--${name} must be a whole number of at least ${min}`);
  return n;
};

if (values.eval === undefined) fail('--eval <plan-compare --out file> is required');
const wanted = whole('pairs', values.pairs, 1);
const parallel = whole('parallel', values.parallel, 1);
const cap = Number(values['max-cost']);
if (!Number.isFinite(cap) || cap <= 0) fail('--max-cost must be a positive number of dollars');

const { createJudge, judgePair, judgeSpec, roughPairCost } = await import('./plan-judge-core.ts');
type PairJudgment = Awaited<ReturnType<typeof judgePair>>;
const judgeNames = values.judges.split(',').map((j) => j.trim());
for (const j of judgeNames) {
  try {
    judgeSpec(j);
  } catch (error) {
    fail(message(error));
  }
}
if (new Set(judgeNames).size !== judgeNames.length) fail('--judges names a judge twice');

const { loadReview } = await import('./plan-review-load.ts');
const data = await loadReview(values.eval ?? '', values, progress).catch((error: unknown) =>
  fail(message(error)),
);
// The arguments that rebuilt an older file's positions, for the command that shows the judgments.
const rebuild = [
  values.selfplay === undefined ? '' : ` --selfplay ${values.selfplay} --seed ${values.seed}`,
  values.file === undefined ? '' : ` --file ${values.file}`,
  values.positions === undefined ? '' : ` --positions ${values.positions}`,
].join('');
const indices = data.pairs.slice(0, wanted).map((_, i) => i);
const estimate = (i: number) => roughPairCost(judgeNames, data, i);

if (values['dry-run']) {
  const lines = indices.map((i) => {
    const pair = data.pairs[i];
    const label = pair === undefined ? '?' : data.positions[pair.position]?.label;
    return `${i + 1}. ${label}: about $${estimate(i).toFixed(3)}`;
  });
  const total = indices.reduce((n, i) => n + estimate(i), 0);
  lines.push(
    `${indices.length} pairs, ${judgeNames.join(' and ')}, each pair in both orders: about $${total.toFixed(2)} (rough: 3.5 characters a token, nothing from the prompt cache, a guessed answer length)`,
  );
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exit(0);
}

const apiKey = process.env.ANTHROPIC_API_KEY?.trim() ?? '';
if (apiKey === '') {
  fail(
    'The judges need your API key in the environment variable ANTHROPIC_API_KEY. Use --dry-run for a rough cost without a call.',
  );
}
const judges = judgeNames.map((name) => createJudge(name, apiKey));
const results: PairJudgment[] = [];
let spent = 0;
let stopped = false;
const out = path.resolve(values.out);
const save = () =>
  writeFile(
    out,
    JSON.stringify(
      {
        review: data.id,
        judges: judgeNames,
        pairs: [...results].sort((x, y) => x.pair - y.pair),
      },
      null,
      1,
    ),
  );

const queue = [...indices];
async function worker(): Promise<void> {
  for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
    if (spent + estimate(i) > cap) {
      stopped = true;
      return;
    }
    const result = await judgePair(judges, data, i);
    const cost = result.calls.reduce((n, c) => n + c.costUsd, 0);
    spent += cost;
    results.push(result);
    const failures = result.calls.filter((c) => c.failure !== null).map((c) => c.failure);
    progress(
      `pair ${i + 1}/${indices.length}: ${result.verdict} ($${cost.toFixed(3)}, $${spent.toFixed(2)} so far)${failures.length === 0 ? '' : `; failed: ${failures.join('; ')}`}`,
    );
    await save();
    if (results.length === 1 && result.verdict === 'failed') {
      queue.length = 0;
      fail(`every call of the first pair failed: ${failures.join('; ')}`);
    }
  }
}
await Promise.all(Array.from({ length: parallel }, worker));
await save();

// The summary: how consistent the judges are, then each setup by the verdicts that stood.
const lines: string[] = [];
const judged = results.filter((r) => r.verdict !== 'failed');
lines.push(
  `${results.length} pairs judged${stopped ? ` (stopped: the next pair would probably pass the cap of $${cap})` : ''}; cost $${spent.toFixed(2)}.`,
);
for (const name of judgeNames) {
  const both = judged.flatMap((r) => {
    const mine = r.calls.filter((c) => c.judge === name && c.verdict !== null);
    return mine.length === 2 ? [mine[0]?.verdict === mine[1]?.verdict] : [];
  });
  lines.push(
    `${name}: the same verdict in both orders in ${both.filter(Boolean).length} of ${both.length} pairs.`,
  );
}
const counts = (v: string) => judged.filter((r) => r.verdict === v).length;
lines.push(
  `Verdicts that every call agreed on: ${counts('a') + counts('b')} for one plan, ${counts('equal')} equal, ${counts('bad')} both bad; ${counts('split')} split.`,
  '',
  '| Setup | Preferred | Equal | Both bad | Lost |',
  '| --- | --- | --- | --- | --- |',
);
const tally = data.arms.map(() => ({ won: 0, equal: 0, bad: 0, lost: 0 }));
for (const r of judged) {
  const pair = data.pairs[r.pair];
  const position = pair === undefined ? undefined : data.positions[pair.position];
  if (pair === undefined || position === undefined) continue;
  const a = position.groups[pair.a]?.arms ?? [];
  const b = position.groups[pair.b]?.arms ?? [];
  for (const [mine, theirs, side] of [
    [a, b, 'a'],
    [b, a, 'b'],
  ] as const) {
    for (const arm of mine) {
      const t = tally[arm];
      if (t === undefined) continue;
      if (r.verdict === side) t.won += theirs.length;
      else if (r.verdict === 'equal') t.equal += theirs.length;
      else if (r.verdict === 'bad') t.bad += theirs.length;
      else if (r.verdict === 'a' || r.verdict === 'b') t.lost += theirs.length;
    }
  }
}
for (const [arm, t] of tally.entries()) {
  if (t.won + t.equal + t.bad + t.lost === 0) continue;
  lines.push(`| ${data.arms[arm]} | ${t.won} | ${t.equal} | ${t.bad} | ${t.lost} |`);
}
lines.push(
  '',
  'Each count is a comparison with another setup; setups that wrote the same plan share the verdict. Split verdicts are left out.',
  `Check the reasons: node tools/ai/plan-review.ts --eval ${values.eval}${rebuild} --judgments ${values.out} --out plan-review.html`,
);
process.stdout.write(`${lines.join('\n')}\n`);
progress(`written: ${out}`);
