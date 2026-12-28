// Which tests a pull request needs. When every changed file is Markdown outside `apps/`, only `tools/docs` reads it, so CI
// runs just that. When every changed file is under `apps/web/` or is Markdown, the change cannot affect the
// packages' tests (the packages import and read nothing of the app), so CI runs only the web tests and the tool tests, which
// do read web files and documents. Anything else runs the whole PR tier. The `Coverage` workflow skips its run for the same
// changes.
//
//   node tools/test/scope.ts --base HEAD^1 --head HEAD
//
// prints the arguments to add to `pnpm test:pr`: the path or `--project` filters, or an empty line for the whole tier.

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const WEB_PROJECTS: readonly string[] = ['@commander-arena/web', '@commander-arena/tools'];

export const DOC_TESTS = 'tools/docs';

/** The `pnpm test:pr` arguments for a change of these files; none means the whole tier. */
export function scopeArgs(changed: readonly string[]): string[] {
  const docsOnly =
    changed.length > 0 &&
    changed.every((file) => file.endsWith('.md') && !file.startsWith('apps/'));
  if (docsOnly) return [DOC_TESTS];
  const webOnly =
    changed.length > 0 &&
    changed.every((file) => file.startsWith('apps/web/') || file.endsWith('.md'));
  return webOnly ? WEB_PROJECTS.map((name) => `--project=${name}`) : [];
}

/** The files that differ between two commits. A rename counts as both paths, so a file moved into the app is seen. */
export function changedFiles(root: string, base: string, head: string): string[] {
  const out = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, head], {
    cwd: root,
    encoding: 'utf8',
  });
  return out.split('\0').filter(Boolean);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: 'string' }, head: { type: 'string' } } });
  if (values.base === undefined || values.head === undefined)
    throw new Error('Usage: node tools/test/scope.ts --base <commit> --head <commit>');
  console.log(scopeArgs(changedFiles(process.cwd(), values.base, values.head)).join(' '));
}
