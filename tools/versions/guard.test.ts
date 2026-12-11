import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { DIGESTS_FILE } from './files.ts';
import { violations } from './guard.ts';
import { type TempRepo, tempRepo } from './temp-repo.ts';

const ENGINE = 'packages/engine/src/version.ts';
const PARSER = 'packages/cards/src/version.ts';
const engine = (n: number, comment = 'Old.') =>
  `/** ${comment} */\nexport const ENGINE_VERSION = ${n};\n`;

/** The guard over a pull request that changes these files, from base to head texts. */
function check(
  files: Readonly<Record<string, readonly [string | null, string | null]>>,
  headRef = 'support-some-deck',
) {
  return violations({
    headRef,
    changed: Object.keys(files),
    read: (side, file) => files[file]?.[side === 'base' ? 0 : 1] ?? null,
  });
}

describe('the versions guard', () => {
  test('a pull request that leaves the guarded files alone passes', () => {
    expect(check({ 'packages/engine/src/rules.ts': ['a', 'b'] })).toEqual([]);
  });

  test('a bump of ENGINE_VERSION or PARSER_VERSION fails, naming the file and the numbers', () => {
    expect(check({ [ENGINE]: [engine(285), engine(286)] })).toEqual([
      `${ENGINE}: ENGINE_VERSION changes from 285 to 286`,
    ]);
    const parser = (n: number) => `export const PARSER_VERSION = ${n};\n`;
    expect(check({ [PARSER]: [parser(292), parser(293)] })).toHaveLength(1);
  });

  test('a comment-only edit of a version file passes', () => {
    expect(check({ [ENGINE]: [engine(285), engine(285, 'New.')] })).toEqual([]);
  });

  test('removing the constant line fails', () => {
    expect(check({ [ENGINE]: [engine(285), '// gone\n'] })).toHaveLength(1);
  });

  test('any change of the derive digests fails', () => {
    expect(check({ [DIGESTS_FILE]: ['[]\n', '[1]\n'] })).toEqual([`${DIGESTS_FILE} changes`]);
  });

  test('the versions-bump branch may change them all', () => {
    const all = {
      [ENGINE]: [engine(285), engine(286)],
      [DIGESTS_FILE]: ['[]\n', '[1]\n'],
    } as const;
    expect(check(all, 'versions-bump')).toEqual([]);
    expect(check(all, 'fork:versions-bump')).toHaveLength(2);
  });
});

describe('the command', () => {
  let repo: TempRepo | undefined;
  afterEach(() => {
    repo?.remove();
    repo = undefined;
  });

  const guard = fileURLToPath(new URL('./guard.ts', import.meta.url));
  const run = (r: TempRepo, ...args: string[]) =>
    spawnSync(process.execPath, [guard, ...args], { cwd: r.root, encoding: 'utf8' });

  test('reads the changes between two commits with git and exits 1 on a bump, 0 otherwise', () => {
    const r = tempRepo();
    repo = r;
    const base = r.commit({ [ENGINE]: engine(285), 'packages/engine/src/rules.ts': 'a\n' });
    const code = r.commit({ 'packages/engine/src/rules.ts': 'b\n' });
    const bumped = r.commit({ [ENGINE]: engine(286) });

    const ok = run(r, '--base', base, '--head', code, '--head-ref', 'fix-thing');
    expect(ok.status, ok.stderr).toBe(0);

    const bad = run(r, '--base', base, '--head', bumped, '--head-ref', 'fix-thing');
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('ENGINE_VERSION changes from 285 to 286');

    const bot = run(r, '--base', base, '--head', bumped, '--head-ref', 'versions-bump');
    expect(bot.status, bot.stderr).toBe(0);
  });

  test('missing arguments exit 2', () => {
    const r = tempRepo();
    repo = r;
    expect(run(r, '--base', 'HEAD').status).toBe(2);
  });
});
