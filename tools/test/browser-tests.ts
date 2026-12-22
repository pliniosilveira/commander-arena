// The browser tests of the nightly run, with one retry for the failures that can come from something other than the code: a test that ran
// out of time, and a test whose game has a random seed. Playwright's own `retries` would retry every failure.
//
//   node tools/test/browser-tests.ts --name <job> [--config <file>] [--random] [--shard <n/m>]
//
// `--random`: every test of this config plays with a random seed (multiplayer and the campaign). In the others, the menu helper
// (`apps/web/e2e/harness/menu.ts`) marks a test that starts a game without fixing the seed.
//
// The retry runs one test at a time and keeps traces. Results: `apps/web/test-results/`; flaky tests: `.test-results/flaky/<job>.md`.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { type FlakyTest, writeFlaky } from './flaky.ts';

/** The annotation of `apps/web/e2e/harness/menu.ts` on a test whose game has a random seed. */
export const RANDOM_SEED = 'random seed';
/** More failures than this are not bad luck, and retrying them one by one would use up the time of the job. */
export const MAX_RETRIES = 10;

interface Result {
  readonly status: string;
  readonly errors?: readonly { readonly message?: string }[];
}
interface Spec {
  readonly id: string;
  readonly title: string;
  readonly ok: boolean;
  readonly file: string;
  readonly line: number;
  readonly tests: readonly {
    readonly annotations: readonly { readonly type: string }[];
    readonly results: readonly Result[];
  }[];
}
interface Suite {
  readonly specs?: readonly Spec[];
  readonly suites?: readonly Suite[];
}
export interface BrowserReport {
  readonly config: { readonly rootDir: string };
  readonly errors: readonly unknown[];
  readonly suites: readonly Suite[];
}

const specsOf = (suite: Suite): Spec[] => [
  ...(suite.specs ?? []),
  ...(suite.suites ?? []).flatMap(specsOf),
];

function canRetry(spec: Spec, allRandom: boolean): boolean {
  if (allRandom) return true;
  return spec.tests.some(
    (t) =>
      t.annotations.some((a) => a.type === RANDOM_SEED) ||
      t.results.some((r) => r.status === 'timedOut'),
  );
}

/** The failed tests to run again, and whether passing them would make the run pass. */
export function retryPlan(
  report: BrowserReport,
  allRandom: boolean,
): { readonly retry: readonly Spec[]; readonly canPass: boolean } {
  const failed = report.suites.flatMap(specsOf).filter((spec) => !spec.ok);
  const retry = failed.filter((spec) => canRetry(spec, allRandom));
  // An error outside a test (a file that does not load, a server that does not start) is not repaired by a retry.
  if (report.errors.length > 0 || retry.length > MAX_RETRIES) return { retry: [], canPass: false };
  return { retry, canPass: failed.length > 0 && retry.length === failed.length };
}

/** The retried tests that passed the second time. */
export function passedOnRetry(retried: readonly Spec[], second: BrowserReport): Spec[] {
  const ok = new Set(
    second.suites
      .flatMap(specsOf)
      .filter((spec) => spec.ok)
      .map((spec) => spec.id),
  );
  return retried.filter((spec) => ok.has(spec.id));
}

const failureOf = (spec: Spec): string =>
  spec.tests
    .flatMap((t) => t.results.flatMap((r) => (r.errors ?? []).map((e) => e.message ?? '')))
    .join('\n')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the colours of the terminal in Playwright's messages
    .replace(/\u001b\[[0-9;]*m/g, '');

function main(): number {
  const { values } = parseArgs({
    options: {
      name: { type: 'string' },
      config: { type: 'string', default: 'playwright.config.ts' },
      random: { type: 'boolean', default: false },
      shard: { type: 'string' },
    },
  });
  const { name } = values;
  if (name === undefined) throw new Error('Pass --name <job>.');
  const web = fileURLToPath(new URL('../../apps/web', import.meta.url));
  const cli = resolve(web, 'node_modules/@playwright/test/cli.js');

  /** Runs Playwright; the report is null when it wrote none. */
  const run = (label: string, args: readonly string[]) => {
    const file = resolve(web, `test-results/${name}-${label}.json`);
    rmSync(file, { force: true });
    const { status } = spawnSync(
      process.execPath,
      [
        cli,
        'test',
        `--config=${values.config}`,
        '--reporter=list,json',
        `--output=test-results/${name}-${label}`,
        ...args,
      ],
      { cwd: web, stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: file } },
    );
    const report = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as BrowserReport)
      : null;
    return { status: status ?? 1, report };
  };

  const first = run('first', values.shard === undefined ? [] : [`--shard=${values.shard}`]);
  if (first.status === 0 || first.report === null) return first.status;
  const { retry, canPass } = retryPlan(first.report, values.random);
  if (retry.length === 0) return first.status;

  console.log(`\nRetrying once (out of time, or a random seed): ${retry.length} test(s)\n`);
  const folder = relative(web, first.report.config.rootDir);
  const places = new Set(retry.map((spec) => `${folder}/${spec.file}:${spec.line}`));
  const second = run('retry', [...places, '--workers=1', '--trace=retain-on-failure']);
  const passed = second.report === null ? [] : passedOnRetry(retry, second.report);
  writeFlaky(
    name,
    passed.map(
      (spec): FlakyTest => ({
        test: `${folder}/${spec.file} > ${spec.title}`,
        failure: failureOf(spec),
      }),
    ),
    fileURLToPath(new URL(`../../.test-results/flaky/${name}.md`, import.meta.url)),
  );
  return canPass && passed.length === retry.length ? 0 : first.status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
