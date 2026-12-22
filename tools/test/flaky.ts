// The flaky tests of the nightly run: tests that failed and then passed on their one retry. A test is retried only when its failure can
// come from something other than the code: it ran out of time, or it has a random factor (a random game seed or random inputs). Any other
// failure is the same on a second try, so it fails the night at once.
//
// A retry must not hide a bug that a random input found, so the first failure is kept: each job writes a report with it (the seed
// included, when the message has one), and the `check` job of `full.yml` puts the reports on one issue.
//
//   node tools/test/flaky.ts --vitest <vitest-results.json> --name <job> --out <file.md>
//
// Vitest retries by itself (`--retry.condition` in `full.yml`); browser tests go through `browser-tests.ts`.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export interface FlakyTest {
  readonly test: string;
  /** The message of the failure that the retry did not repeat. */
  readonly failure: string;
}

interface VitestReport {
  readonly testResults: readonly {
    readonly name: string;
    readonly assertionResults: readonly {
      readonly fullName: string;
      readonly status: string;
      readonly failureMessages: readonly string[] | null;
    }[];
  }[];
}

/** Vitest keeps the messages of the failed tries of a test that passed in the end. */
export function flakyVitest(report: VitestReport, root = process.cwd()): FlakyTest[] {
  return report.testResults.flatMap((file) =>
    file.assertionResults.flatMap((t) => {
      const failure = t.failureMessages?.[0];
      if (t.status !== 'passed' || failure === undefined) return [];
      return [{ test: `${file.name.replace(`${root}/`, '')} > ${t.fullName}`, failure }];
    }),
  );
}

const MAX_LINES = 12;
const MAX_CHARS = 800;

/** The report of one job; empty when no test was flaky. The messages are quoted as code, so nothing in them is read as Markdown. */
export function flakyMarkdown(job: string, tests: readonly FlakyTest[]): string {
  return tests
    .map(({ test, failure }) => {
      const message = failure
        .split('\n')
        .filter((line) => !/^\s+at /.test(line))
        .slice(0, MAX_LINES)
        .join('\n')
        .slice(0, MAX_CHARS)
        .replaceAll('~~~', '~ ~ ~');
      return `~~~text\n${job}: ${test.replaceAll('\n', ' ')}\n\n${message}\n~~~\n`;
    })
    .join('\n');
}

/** Writes the report file, and the summary page of the job on GitHub; writes nothing when no test was flaky. */
export function writeFlaky(job: string, tests: readonly FlakyTest[], out: string): void {
  if (tests.length === 0) return;
  const text = flakyMarkdown(job, tests);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary !== undefined) appendFileSync(summary, `## Passed only on the retry\n\n${text}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      vitest: { type: 'string' },
      name: { type: 'string' },
      out: { type: 'string' },
    },
  });
  if (values.vitest === undefined || values.name === undefined || values.out === undefined) {
    throw new Error('Usage: flaky.ts --vitest <results.json> --name <job> --out <file.md>');
  }
  // A cancelled run leaves no results file: that job has failed already.
  if (existsSync(values.vitest)) {
    const report = JSON.parse(readFileSync(values.vitest, 'utf8')) as VitestReport;
    writeFlaky(values.name, flakyVitest(report), values.out);
  }
}
