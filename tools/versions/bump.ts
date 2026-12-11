// The bumps after a merge (run by `.github/workflows/versions.yml` on a checkout of `main` with its
// full history). Pull requests no longer change the versions or the derive digests (`files.ts` says
// why), so this decides and applies them once for everything merged since the last bump:
//
// - `ENGINE_VERSION` goes up by one when a file under `packages/engine/src/`, other than its
//   `version.ts`, changed since the last commit that changed the constant; `PARSER_VERSION` the same
//   with `packages/cards/src/`. A comment-only edit of a version file is not a bump.
// - After an engine bump the derive digests are regenerated (every game state records the version, so
//   they always change). Nothing else is regenerated: pull requests commit their golden card files.
//
//   node tools/versions/bump.ts [--plan]
//
// Prints one JSON line: { engine: {from, to} | null, parser: {from, to} | null, digestsChanged }, and
// exits 0 whether or not anything changed (1 on an error). `--plan` only says which versions go up: it
// reads git and writes nothing, so it runs before `pnpm install` and a merge that needs no bump costs
// seconds. Only an engine bump needs the dependencies, for vitest.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  DIGESTS_FILE,
  DIGESTS_TEST,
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

// The PR tier skips the time budgets of other tests, which say nothing about the bump.
const TIER = { TEST_TIER: 'pr' } as const;

/** Writes the bumps of the plan and regenerates the derive digests after an engine bump. */
export function bump(repo: Repo): Summary {
  const bumps = plan(repo.git, repo.read);
  for (const file of VERSION_FILES) {
    const change = bumps[file.name];
    if (change !== null) {
      repo.write(file.path, writeVersion(repo.read(file.path), file.constant, change.to));
    }
  }
  if (
    bumps.engine !== null &&
    !repo.runTest(DIGESTS_TEST, { ...TIER, UPDATE_DERIVE_DIGESTS: '1' })
  ) {
    throw new Error(`${DIGESTS_TEST} failed while regenerating the digests`);
  }
  return { ...bumps, digestsChanged: dirty(repo.git, DIGESTS_FILE) };
}

const HELP = `node tools/versions/bump.ts [--plan]

Raises ENGINE_VERSION and PARSER_VERSION when their package's source changed since the last bump, and
regenerates the derive digests after an engine bump. Prints one JSON line. --plan only prints which
versions go up and writes nothing.`;

export function run(argv: readonly string[]): number {
  let values: { plan?: boolean; help?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { plan: { type: 'boolean' }, help: { type: 'boolean' } },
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
    const out = values.plan === true ? plan(repo.git, repo.read) : bump(repo);
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
