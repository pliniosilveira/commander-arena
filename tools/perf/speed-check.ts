// The speed check of the nightly run: this checkout against older commits, on one machine, playing the same moves.
//
//   node tools/perf/speed-check.ts --against <commit> [--against <commit> ...] [--rounds 3] [--report <file.md>]
//
// GitHub's machines differ too much in speed for limits in milliseconds, so nothing is compared with a stored time. This checkout records
// seeded games on real precons; every version replays the moves they all agree on, in turns, one process at a time (`speed-probe.ts`).
// More than 30% slower (`speed-compare.ts`), and again when measured a second time, is exit code 1.
//
// `speed-baseline.json` holds a commit that every run is compared with too, so that small slowdowns do not add up unseen. Moving it to a
// newer commit accepts a slowdown: a commit given with `--against` that is older than the baseline is skipped. It also has to move when the
// rules have changed so much that the old version no longer plays the same games.

import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { type Comparison, compare, table } from './speed-compare.ts';
import type { RecordedGame, Times } from './speed-probe.ts';

/** Fewer shared moves than this, over all the games, say nothing about the speed of a real board. */
const MIN_STEPS = 300;

const { values } = parseArgs({
  options: {
    against: { type: 'string', multiple: true, default: [] },
    rounds: { type: 'string', default: '3' },
    report: { type: 'string' },
  },
});
const rounds = Number(values.rounds);
const root = fileURLToPath(new URL('../..', import.meta.url));
const probe = fileURLToPath(new URL('./speed-probe.ts', import.meta.url));
const git = (...args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const isAncestor = (a: string, b: string): boolean => {
  try {
    git('merge-base', '--is-ancestor', a, b);
    return true;
  } catch {
    return false;
  }
};

const baseline = git(
  'rev-parse',
  '--verify',
  `${(JSON.parse(readFileSync(new URL('./speed-baseline.json', import.meta.url), 'utf8')) as { commit: string }).commit}^{commit}`,
);
const commits = [
  ...new Set([
    ...values.against
      .map((ref) => git('rev-parse', '--verify', `${ref}^{commit}`))
      .filter((commit) => !isAncestor(commit, baseline)),
    baseline,
  ]),
];

const folder = mkdtempSync(join(tmpdir(), 'speed-check-'));
const games = join(folder, 'games.json');
const run = (checkout: string, mode: string, ...args: string[]): string =>
  execFileSync(
    process.execPath,
    [probe, '--root', checkout, '--mode', mode, '--games', games, ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );

interface Version {
  readonly commit: string;
  readonly checkout: string;
  /** The moves of each game that this version and the current one share. */
  readonly steps: readonly number[];
}

/** Measures one older version against this one; the two take turns, and swap who goes first. */
function measure(version: Version): Comparison[] {
  const limits = ['--steps', version.steps.join(',')];
  const before: Times[] = [];
  const after: Times[] = [];
  for (let i = 0; i < rounds; i++) {
    const turns: [string, Times[]][] = [
      [version.checkout, before],
      [root, after],
    ];
    for (const [checkout, times] of i % 2 === 0 ? turns : turns.reverse()) {
      times.push(JSON.parse(run(checkout, 'measure', ...limits)) as Times);
    }
  }
  return compare(before, after);
}

const report: string[] = [];
let failed = false;
const checkouts: string[] = [];
try {
  run(root, 'record');
  const recorded = JSON.parse(readFileSync(games, 'utf8')) as RecordedGame[];
  const all = recorded.reduce((n, g) => n + g.steps.length, 0);
  for (const commit of commits) {
    const checkout = join(folder, commit);
    git('worktree', 'add', '--detach', checkout, commit);
    checkouts.push(checkout);
    execFileSync('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], {
      cwd: checkout,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const steps = JSON.parse(run(checkout, 'follow')) as number[];
    const shared = steps.reduce((a, b) => a + b, 0);
    const name = `${commit === baseline ? 'the fixed baseline' : 'the last green night'}, ${commit.slice(0, 9)}`;
    if (shared < MIN_STEPS) {
      report.push(
        `### Against ${name}\n\nNot compared: the two versions share only ${shared} of ${all} moves.\n`,
      );
      // The last night is only the closer of the two; without the baseline nothing is checked, and that must not go unseen.
      if (commit === baseline) {
        failed = true;
        report.push('Move `tools/perf/speed-baseline.json` to a newer commit.\n');
      }
      continue;
    }
    const version = { commit, checkout, steps };
    let rows = measure(version);
    if (rows.some((r) => r.slower)) {
      const again = measure(version);
      rows = again.map((r, i) => ({ ...r, slower: r.slower && rows[i]?.slower === true }));
    }
    report.push(table(`Against ${name} (${shared} of ${all} moves)`, rows));
    if (rows.some((r) => r.slower)) {
      failed = true;
      const paths = ['packages/engine/src', 'packages/cards/src'];
      const log = git('log', '--no-merges', '--format=%h %s', `${commit}..HEAD`, '--', ...paths);
      const lines = log.split('\n');
      const more = lines.length > 40 ? `\n... and ${lines.length - 40} more` : '';
      report.push(
        `Engine and card commits in between:\n\n~~~text\n${lines.slice(0, 40).join('\n')}${more}\n~~~\n`,
      );
    }
  }
} finally {
  for (const checkout of checkouts) git('worktree', 'remove', '--force', checkout);
  rmSync(folder, { recursive: true, force: true });
}
const text = `## Speed: ${failed ? 'slower than allowed' : 'within the limit'}\n\n${report.join('\n')}`;
process.stdout.write(`${text}\n`);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary !== undefined) appendFileSync(summary, `${text}\n`);
if (values.report !== undefined) writeFileSync(values.report, text);
process.exitCode = failed ? 1 : 0;
