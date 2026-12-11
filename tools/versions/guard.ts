// The versions guard of CI (pull requests only): a pull request does not change `ENGINE_VERSION`,
// `PARSER_VERSION` or the derive digests. `versions.yml` bumps and regenerates them after the merge,
// on the branch `versions-bump`, the one head branch allowed to change them (`files.ts` says why).
// A comment of a version file may change; its constant may not.
//
//   node tools/versions/guard.ts --base <rev> --head <rev> --head-ref <branch>
//
// Exit 0: nothing guarded changed, or the head branch is `versions-bump`; 1: a guarded change, listed
// on stderr; 2: wrong arguments or a git error.

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BUMP_BRANCH, DIGESTS_FILE, readVersion, VERSION_FILES } from './files.ts';

export interface GuardInput {
  /** The pull request's head branch. */
  readonly headRef: string;
  /** The paths the pull request changes. */
  readonly changed: readonly string[];
  /** A file's text at the base or at the head, or null when it does not exist there. */
  readonly read: (side: 'base' | 'head', path: string) => string | null;
}

/** What the pull request must not change, one sentence each; empty when it may merge. */
export function violations(input: GuardInput): string[] {
  if (input.headRef === BUMP_BRANCH) return [];
  const found: string[] = [];
  const changed = new Set(input.changed);
  for (const file of VERSION_FILES) {
    if (!changed.has(file.path)) continue;
    const before = readVersion(input.read('base', file.path) ?? '', file.constant);
    const after = readVersion(input.read('head', file.path) ?? '', file.constant);
    if (before !== after) {
      found.push(`${file.path}: ${file.constant} changes from ${before} to ${after}`);
    }
  }
  if (changed.has(DIGESTS_FILE)) found.push(`${DIGESTS_FILE} changes`);
  return found;
}

const HELP = `node tools/versions/guard.ts --base <rev> --head <rev> --head-ref <branch>

Fails when the changes from <base> to <head> change ENGINE_VERSION, PARSER_VERSION or the derive
digests, unless <branch> is ${BUMP_BRANCH}.`;

function git(args: readonly string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function show(rev: string, path: string): string | null {
  try {
    return git(['show', `${rev}:${path}`]);
  } catch {
    return null;
  }
}

export function run(argv: readonly string[]): number {
  let values: { base?: string; head?: string; 'head-ref'?: string; help?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        base: { type: 'string' },
        head: { type: 'string' },
        'head-ref': { type: 'string' },
        help: { type: 'boolean' },
      },
    }));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${HELP}\n`);
    return 2;
  }
  if (values.help === true) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  const { base, head } = values;
  const headRef = values['head-ref'];
  if (base === undefined || head === undefined || headRef === undefined) {
    process.stderr.write(`${HELP}\n`);
    return 2;
  }
  let changed: string[];
  try {
    changed = git(['diff', '--name-only', '--no-renames', base, head]).split('\n').filter(Boolean);
  } catch (error) {
    process.stderr.write(`git diff failed: ${(error as Error).message}\n`);
    return 2;
  }
  const found = violations({
    headRef,
    changed,
    read: (side, path) => show(side === 'base' ? base : head, path),
  });
  if (found.length === 0) {
    process.stdout.write('versions guard: no version or derive digest changed\n');
    return 0;
  }
  process.stderr.write(
    `A pull request does not bump ENGINE_VERSION or PARSER_VERSION and does not regenerate the derive digests:\n${found.map((f) => `- ${f}`).join('\n')}\nTake main's version of these lines and files; versions.yml bumps and regenerates them after the merge (AGENTS.md, "Git workflow").\n`,
  );
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
