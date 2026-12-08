// The blind review of the plans of a plan-compare run (issue 846): writes one HTML page that shows each position and two different
// plans of the Claude arms side by side, without saying which setup wrote which, for a person to judge; its Results tab ranks the
// setups by those judgments. No call goes out and nothing is sent anywhere: the page runs from the disk and keeps the judgments in
// the browser (export them as JSON to keep them).
//
//   node tools/ai/plan-review.ts --eval eval.json --out plan-review.html
//   node tools/ai/plan-review.ts --eval eval.json --selfplay 8 --positions 60 --out plan-review.html
//
// --eval       the plan-compare --out file
// --out        the page to write (default plan-review.html)
// A file written before plan-compare saved each position's summary needs its positions rebuilt, with the arguments of that run:
// --selfplay <games> [--seed <n>] or --file <games.json.gz>, and --positions <n>. The labels must match, or nothing is written.

import '../corpus/register.ts';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    eval: { type: 'string' },
    out: { type: 'string', default: 'plan-review.html' },
    selfplay: { type: 'string' },
    file: { type: 'string' },
    positions: { type: 'string' },
    seed: { type: 'string', default: '1' },
  },
});

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};
const progress = (message: string) => process.stderr.write(`${message}\n`);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

if (values.eval === undefined) fail('--eval <plan-compare --out file> is required');
const text = await readFile(path.resolve(values.eval ?? ''), 'utf8').catch((error: unknown) =>
  fail(`cannot read ${values.eval}: ${message(error)}`),
);

const { parseEvalFile, reviewData } = await import('./plan-review-data.ts');
const { reviewPage } = await import('./plan-review-page.ts');
type Summary = NonNullable<ReturnType<typeof parseEvalFile>['positions'][number]['summary']>;

let file: ReturnType<typeof parseEvalFile>;
try {
  file = parseEvalFile(JSON.parse(text));
} catch (error) {
  file = fail(message(error));
}

let summaries: (Summary | undefined)[] = [];
if (file.positions.some((p) => p.summary === undefined)) {
  if (values.selfplay === undefined && values.file === undefined) {
    fail(
      `${values.eval} does not hold the positions' boards (it is older than the review): give the arguments of its run, --selfplay <games> [--seed <n>] or --file <games.json.gz>, and --positions <n>`,
    );
  }
  const whole = (name: string, value: string | undefined, min: number): number => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min)
      fail(`--${name} must be a whole number of at least ${min}`);
    return n;
  };
  const wanted = whole('positions', values.positions, 1);
  const { spread, summaryOf } = await import('./plan-compare-core.ts');
  const { fileCandidates, selfPlayCandidates } = await import('./plan-compare-positions.ts');
  const candidates = await (values.file === undefined
    ? selfPlayCandidates(
        whole('selfplay', values.selfplay, 1),
        whole('seed', values.seed, 0),
        progress,
      )
    : fileCandidates(values.file, progress)
  ).catch((error: unknown) => fail(message(error)));
  const positions = spread(candidates, wanted);
  if (positions.length !== file.positions.length) {
    fail(
      `those arguments give ${positions.length} positions, the file has ${file.positions.length}: use the arguments of its run`,
    );
  }
  for (const [i, p] of positions.entries()) {
    const label = file.positions[i]?.label;
    if (p.label !== label) {
      fail(
        `position ${i + 1} is "${p.label}", the file has "${label}": use the arguments of its run`,
      );
    }
  }
  summaries = positions.map(summaryOf);
}

const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
const data = reviewData(file, id, summaries);
await writeFile(path.resolve(values.out), reviewPage(data));
const shown = data.positions.filter((p) => p.groups.length > 1).length;
progress(
  `written: ${path.resolve(values.out)} (${data.pairs.length} pairs of different plans at ${shown} of ${data.positions.length} positions; open it in a browser)`,
);
