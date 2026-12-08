// The blind review of the plans of a plan-compare run (issue 846): writes one HTML page that shows each position and two different
// plans of the Claude arms side by side, without saying which setup wrote which, for a person to judge; its Results tab ranks the
// setups by those judgments. No call goes out and nothing is sent anywhere: the page runs from the disk and keeps the judgments in
// the browser (export them as JSON to keep them).
//
//   node tools/ai/plan-review.ts --eval eval.json --out plan-review.html
//   node tools/ai/plan-review.ts --eval eval.json --selfplay 8 --positions 60 --out plan-review.html
//   node tools/ai/plan-review.ts --eval eval.json --judgments plan-judgments.json --out plan-review.html
//
// --eval       the plan-compare --out file
// --out        the page to write (default plan-review.html)
// --judgments  a plan-judge.ts output of the same file: the page then checks the judge (its verdicts and reasons shown; you say
//              whether it is right) instead of asking for your own verdicts
// A file written before plan-compare saved each position's summary needs its positions rebuilt, with the arguments of that run:
// --selfplay <games> [--seed <n>] or --file <games.json.gz>, and --positions <n>. The labels must match, or nothing is written.

import '../corpus/register.ts';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    eval: { type: 'string' },
    out: { type: 'string', default: 'plan-review.html' },
    judgments: { type: 'string' },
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

const { loadReview } = await import('./plan-review-load.ts');
const { reviewPage } = await import('./plan-review-page.ts');
const data = await loadReview(values.eval ?? '', values, progress).catch((error: unknown) =>
  fail(message(error)),
);
let page: string;
try {
  const judgments =
    values.judgments === undefined
      ? undefined
      : (JSON.parse(await readFile(path.resolve(values.judgments), 'utf8')) as Parameters<
          typeof reviewPage
        >[1]);
  page = reviewPage(data, judgments);
} catch (error) {
  page = fail(`${values.judgments}: ${message(error)}`);
}
await writeFile(path.resolve(values.out), page);
const shown = data.positions.filter((p) => p.groups.length > 1).length;
progress(
  `written: ${path.resolve(values.out)} (${data.pairs.length} pairs of different plans at ${shown} of ${data.positions.length} positions; open it in a browser)`,
);
