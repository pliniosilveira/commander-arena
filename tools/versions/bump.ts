// The bumps after a merge (run by `.github/workflows/versions.yml` on a checkout of `main` with its
// full history). Pull requests no longer change the versions or the derive digests (`files.ts` says
// why), so this decides and applies them once for everything merged since the last bump:
//
// - `ENGINE_VERSION` goes up by one when a file under `packages/engine/src/`, other than its
//   `version.ts`, changed since the last commit that changed the constant; `PARSER_VERSION` the same
//   with `packages/cards/src/`. A comment-only edit of a version file is not a bump.
// - Then the derive digests and the golden card files are regenerated, so they match `main`.
//
//   node tools/versions/bump.ts [--dry-run]
//
// Prints one JSON line: { engine: {from, to} | null, parser: {from, to} | null, digestsChanged,
// goldenChanged }, and exits 0 whether or not anything changed (1 on an error). `--dry-run` writes
// nothing: it runs the digest and golden checks instead, and a check that fails counts as changed.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  DIGESTS_FILE,
  DIGESTS_TEST,
  GOLDEN_DIR,
  GOLDEN_TEST,
  readVersion,
  VERSION_FILES,
  type VersionFile,
  writeVersion,
} from './files.ts';

/** Runs git with these arguments in the repository and returns its standard output. */
export type Git = (args: readonly string[]) => string;

export interface Bump {
  readonly from: number;
  readonly to: number;
}

export type Plan = Readonly<Record<VersionFile['name'], Bump | null>>;

export interface Summary {
  readonly engine: Bump | null;
  readonly parser: Bump | null;
  readonly digestsChanged: boolean;
  readonly goldenChanged: boolean;
}

/** The last commit that changed the constant's line of a version file. */
export function lastBump(git: Git, file: VersionFile): string {
  const sha = git([
    'log',
    '-1',
    '--format=%H',
    `-G^export const ${file.constant} `,
    '--',
    file.path,
  ]).trim();
  if (sha === '') {
    throw new Error(`no commit changes ${file.constant} in ${file.path}: is the history complete?`);
  }
  return sha;
}

/** Whether a source file of the version, other than the version file, changed from `since` to HEAD. */
export function sourceChanged(git: Git, file: VersionFile, since: string): boolean {
  return git(['diff', '--name-only', '--no-renames', since, 'HEAD', '--', file.sourceDir])
    .split('\n')
    .some((changed) => changed !== '' && changed !== file.path);
}

/** The bump of each version, from the history and the current text of the version files. */
export function plan(git: Git, read: (file: string) => string): Plan {
  const out: Record<string, Bump | null> = {};
  for (const file of VERSION_FILES) {
    const from = readVersion(read(file.path), file.constant);
    if (from === null) throw new Error(`${file.path} has no ${file.constant} line`);
    out[file.name] = sourceChanged(git, file, lastBump(git, file)) ? { from, to: from + 1 } : null;
  }
  return out as Plan;
}

/** Runs one test file with vitest and these variables; true when it passed. Its output goes to stderr. */
export type RunTest = (file: string, env: Readonly<Record<string, string>>) => boolean;

export interface Repo {
  readonly git: Git;
  readonly read: (file: string) => string;
  readonly write: (file: string, text: string) => void;
  readonly runTest: RunTest;
}

/** Whether git sees a change (or a new file) under this path of the working tree. */
const dirty = (git: Git, file: string) => git(['status', '--porcelain', '--', file]).trim() !== '';

// The PR tier skips the golden parse-time budget, which says nothing about the bump.
const TIER = { TEST_TIER: 'pr' } as const;

export function bump(repo: Repo, dryRun: boolean): Summary {
  const bumps = plan(repo.git, repo.read);
  if (dryRun) {
    const digestsPass = repo.runTest(DIGESTS_TEST, { ...TIER, DERIVE_DIGESTS_STRICT: '1' });
    const goldenPass = repo.runTest(GOLDEN_TEST, TIER);
    // Every game state records ENGINE_VERSION, so an engine bump always changes the digests.
    return {
      ...bumps,
      digestsChanged: bumps.engine !== null || !digestsPass,
      goldenChanged: !goldenPass,
    };
  }
  for (const file of VERSION_FILES) {
    const change = bumps[file.name];
    if (change !== null) {
      repo.write(file.path, writeVersion(repo.read(file.path), file.constant, change.to));
    }
  }
  if (!repo.runTest(DIGESTS_TEST, { ...TIER, UPDATE_DERIVE_DIGESTS: '1' })) {
    throw new Error(`${DIGESTS_TEST} failed while regenerating the digests`);
  }
  if (!repo.runTest(GOLDEN_TEST, { ...TIER, UPDATE_GOLDEN: '1' })) {
    throw new Error(`${GOLDEN_TEST} failed while regenerating the golden files`);
  }
  return {
    ...bumps,
    digestsChanged: dirty(repo.git, DIGESTS_FILE),
    goldenChanged: dirty(repo.git, GOLDEN_DIR),
  };
}

const HELP = `node tools/versions/bump.ts [--dry-run]

Raises ENGINE_VERSION and PARSER_VERSION when their package's source changed since the last bump,
then regenerates the derive digests and the golden card files. Prints one JSON line.`;

export function run(argv: readonly string[]): number {
  let values: { 'dry-run'?: boolean; help?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { 'dry-run': { type: 'boolean' }, help: { type: 'boolean' } },
    }));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${HELP}\n`);
    return 1;
  }
  if (values.help === true) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const vitest = path.join(root, 'node_modules/vitest/vitest.mjs');
  const repo: Repo = {
    git: (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }),
    read: (file) => readFileSync(path.join(root, file), 'utf8'),
    write: (file, text) => writeFileSync(path.join(root, file), text),
    runTest: (file, env) =>
      spawnSync(process.execPath, [vitest, 'run', file], {
        cwd: root,
        env: { ...process.env, ...env },
        // The JSON line is the only standard output; vitest reports on stderr.
        stdio: ['ignore', 2, 2],
      }).status === 0,
  };
  try {
    process.stdout.write(`${JSON.stringify(bump(repo, values['dry-run'] === true))}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
