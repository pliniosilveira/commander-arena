// The files that pull requests no longer change and that `versions.yml` updates after a merge
// (`bump.ts`), and the guard that keeps pull requests off them (`guard.ts`). Every two pull requests
// that bumped a version or regenerated the derive digests conflicted on these lines, even when their
// code did not.

/** The branch `versions.yml` writes the bumps to; the only branch allowed to change these files. */
export const BUMP_BRANCH = 'versions-bump';

export interface VersionFile {
  readonly name: 'engine' | 'parser';
  readonly path: string;
  readonly constant: string;
  /** A change of any other file under this directory raises the version. */
  readonly sourceDir: string;
}

export const VERSION_FILES: readonly VersionFile[] = [
  {
    name: 'engine',
    path: 'packages/engine/src/version.ts',
    constant: 'ENGINE_VERSION',
    sourceDir: 'packages/engine/src/',
  },
  {
    name: 'parser',
    path: 'packages/cards/src/version.ts',
    constant: 'PARSER_VERSION',
    sourceDir: 'packages/cards/src/',
  },
];

export const DIGESTS_FILE = 'packages/engine/test/derive-digest.expected.json';
export const DIGESTS_TEST = 'packages/engine/test/derive-differential.test.ts';
export const GOLDEN_DIR = 'packages/cards/test/fixtures/corpus/golden/';
export const GOLDEN_TEST = 'packages/cards/test/golden.test.ts';

const line = (constant: string) => new RegExp(`^export const ${constant} = (\\d+);$`, 'm');

/** The number a version file gives its constant, or null when the file has no such line. */
export function readVersion(text: string, constant: string): number | null {
  const match = line(constant).exec(text);
  return match === null ? null : Number(match[1]);
}

/** The file with its constant set to `value`; the rest of the text is kept. */
export function writeVersion(text: string, constant: string, value: number): string {
  if (readVersion(text, constant) === null) throw new Error(`no ${constant} line to change`);
  return text.replace(line(constant), `export const ${constant} = ${value};`);
}
