import { afterEach, describe, expect, test } from 'vitest';
import { bump, plan, type Repo, type RunTest } from './bump.ts';
import { DIGESTS_FILE, DIGESTS_TEST, readVersion, writeVersion } from './files.ts';
import { type TempRepo, tempRepo } from './temp-repo.ts';

const engineFile = (n: number, comment = 'Bump whenever engine behavior changes.') =>
  `/** ${comment} */\nexport const ENGINE_VERSION = ${n};\n`;
const parserFile = (n: number) => `/** The parser. */\nexport const PARSER_VERSION = ${n};\n`;

let repo: TempRepo | undefined;
afterEach(() => {
  repo?.remove();
  repo = undefined;
});

/** A repository whose last commit bumped both versions (engine 5, parser 7). */
function bumped(): TempRepo {
  const r = tempRepo();
  r.commit({
    'packages/engine/src/version.ts': engineFile(4),
    'packages/engine/src/rules.ts': 'export const a = 1;\n',
    'packages/cards/src/version.ts': parserFile(6),
    'packages/cards/src/parser.ts': 'export const b = 1;\n',
    [DIGESTS_FILE]: '[]\n',
  });
  r.commit({
    'packages/engine/src/version.ts': engineFile(5),
    'packages/cards/src/version.ts': parserFile(7),
  });
  repo = r;
  return r;
}

const planOf = (r: TempRepo) => plan(r.git, r.read);

describe('the plan', () => {
  test('nothing changed since the last bump: no bump', () => {
    expect(planOf(bumped())).toEqual({ engine: null, parser: null });
  });

  test('an engine source change raises ENGINE_VERSION by one, and only it', () => {
    const r = bumped();
    r.commit({ 'packages/engine/src/rules.ts': 'export const a = 2;\n' });
    expect(planOf(r)).toEqual({ engine: { from: 5, to: 6 }, parser: null });
  });

  test('a parser source change raises PARSER_VERSION; a new file counts', () => {
    const r = bumped();
    r.commit({ 'packages/cards/src/convert/new-rule.ts': 'export const c = 1;\n' });
    expect(planOf(r)).toEqual({ engine: null, parser: { from: 7, to: 8 } });
  });

  test('a deleted source file counts', () => {
    const r = bumped();
    r.git(['rm', '-q', 'packages/engine/src/rules.ts']);
    r.git(['commit', '-q', '-m', 'remove']);
    expect(planOf(r).engine).toEqual({ from: 5, to: 6 });
  });

  test('a change outside src (tests, fixtures, docs) does not count', () => {
    const r = bumped();
    r.commit({
      'packages/engine/test/rules.test.ts': 'test\n',
      'packages/cards/test/fixtures/corpus/golden/x.json': '{}\n',
      'docs/ARCHITECTURE.md': 'text\n',
    });
    expect(planOf(r)).toEqual({ engine: null, parser: null });
  });

  test('changes merged before the last bump are covered by it', () => {
    const r = tempRepo();
    repo = r;
    r.commit({
      'packages/engine/src/version.ts': engineFile(4),
      'packages/cards/src/version.ts': parserFile(6),
      'packages/engine/src/rules.ts': 'export const a = 1;\n',
    });
    r.commit({ 'packages/engine/src/rules.ts': 'export const a = 2;\n' });
    r.commit({ 'packages/engine/src/version.ts': engineFile(5) });
    expect(planOf(r).engine).toBeNull();
  });

  test('a comment-only edit of the version file is not a bump: the earlier change still counts', () => {
    const r = bumped();
    r.commit({ 'packages/engine/src/rules.ts': 'export const a = 2;\n' });
    r.commit({ 'packages/engine/src/version.ts': engineFile(5, 'A new comment.') });
    expect(planOf(r).engine).toEqual({ from: 5, to: 6 });
  });

  test('a history without the constant (a shallow clone) is an error, not a silent "no bump"', () => {
    const r = tempRepo();
    repo = r;
    r.commit({ 'packages/engine/src/version.ts': '// nothing\n' });
    r.commit({ 'packages/cards/src/version.ts': parserFile(1) });
    r.write('packages/engine/src/version.ts', engineFile(3));
    expect(() => planOf(r)).toThrow(/no commit changes ENGINE_VERSION/);
  });
});

/** The repository with a stand-in for vitest that records its runs and writes what `effects` says. */
function withTests(r: TempRepo, effects: { digests?: string; fail?: boolean } = {}) {
  const runs: { file: string; env: Readonly<Record<string, string>> }[] = [];
  const runTest: RunTest = (file, env) => {
    runs.push({ file, env });
    if (effects.fail === true) return false;
    if (file === DIGESTS_TEST && env.UPDATE_DERIVE_DIGESTS === '1' && effects.digests) {
      r.write(DIGESTS_FILE, effects.digests);
    }
    return true;
  };
  const target: Repo = { git: r.git, read: r.read, write: r.write, runTest };
  return { target, runs };
}

describe('the bump', () => {
  test('an engine bump writes the new constant, regenerates the digests and says what changed', () => {
    const r = bumped();
    r.commit({ 'packages/engine/src/rules.ts': 'export const a = 2;\n' });
    const { target, runs } = withTests(r, { digests: '[1]\n' });
    expect(bump(target)).toEqual({
      engine: { from: 5, to: 6 },
      parser: null,
      digestsChanged: true,
    });
    expect(r.read('packages/engine/src/version.ts')).toBe(engineFile(6));
    expect(r.read('packages/cards/src/version.ts')).toBe(parserFile(7));
    expect(runs.map((run) => [run.file, run.env.UPDATE_DERIVE_DIGESTS])).toEqual([
      [DIGESTS_TEST, '1'],
    ]);
  });

  test('a parser bump writes only the constant and runs no test', () => {
    const r = bumped();
    r.commit({ 'packages/cards/src/parser.ts': 'export const b = 2;\n' });
    const { target, runs } = withTests(r);
    expect(bump(target)).toEqual({
      engine: null,
      parser: { from: 7, to: 8 },
      digestsChanged: false,
    });
    expect(r.read('packages/cards/src/version.ts')).toBe(parserFile(8));
    expect(runs).toEqual([]);
  });

  test('nothing to do: no file changes and no test runs', () => {
    const r = bumped();
    const { target, runs } = withTests(r);
    expect(bump(target)).toEqual({ engine: null, parser: null, digestsChanged: false });
    expect(r.git(['status', '--porcelain']).trim()).toBe('');
    expect(runs).toEqual([]);
  });

  test('a failing regeneration is an error', () => {
    const r = bumped();
    r.commit({ 'packages/engine/src/rules.ts': 'export const a = 3;\n' });
    const { target } = withTests(r, { fail: true });
    expect(() => bump(target)).toThrow(/digests/);
  });
});

describe('the version line', () => {
  test('is read and written without touching the rest of the file', () => {
    const text = engineFile(285, 'Keep this.');
    expect(readVersion(text, 'ENGINE_VERSION')).toBe(285);
    expect(readVersion(text, 'PARSER_VERSION')).toBeNull();
    expect(writeVersion(text, 'ENGINE_VERSION', 286)).toBe(engineFile(286, 'Keep this.'));
    expect(() => writeVersion(text, 'PARSER_VERSION', 1)).toThrow();
  });
});
