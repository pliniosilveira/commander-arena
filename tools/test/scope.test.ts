import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { tempRepo } from '../versions/temp-repo.ts';
import { changedFiles, DOC_TESTS, scopeArgs, WEB_PROJECTS } from './scope.ts';

const ROOT = new URL('../../', import.meta.url);
const WEB = WEB_PROJECTS.map((name) => `--project=${name}`);

test('a change of the web app and Markdown only runs the web and tool tests', () => {
  expect(scopeArgs(['apps/web/src/App.tsx'])).toEqual(WEB);
  expect(scopeArgs(['apps/web/worker/index.ts', 'README.md', 'docs/ROADMAP.md'])).toEqual(WEB);
  expect(scopeArgs(['apps/web/src/jokes/README.md'])).toEqual(WEB);
});

test('a change of Markdown outside the apps runs only the document tests', () => {
  expect(scopeArgs(['docs/ARCHITECTURE.md'])).toEqual([DOC_TESTS]);
  expect(scopeArgs(['.claude/skills/ai-coach/SKILL.md', 'AGENTS.md'])).toEqual([DOC_TESTS]);
  expect(existsSync(new URL(`${DOC_TESTS}/docs.test.ts`, ROOT))).toBe(true);
});

test.each([
  'packages/engine/src/index.ts',
  'packages/ai/test/a.test.ts',
  'tools/test/scope.ts',
  'package.json',
  'pnpm-lock.yaml',
  'vitest.config.ts',
  '.github/workflows/ci.yml',
  'decks/hofri.txt',
  'reports/templates.json',
  'apps/other/a.ts',
])('a change of %s runs the whole tier, also next to a web change', (file) => {
  expect(scopeArgs([file])).toEqual([]);
  expect(scopeArgs(['apps/web/src/App.tsx', file])).toEqual([]);
});

test('no changed file runs the whole tier', () => {
  expect(scopeArgs([])).toEqual([]);
});

test('a file moved from a package into the app counts as a package change', () => {
  const repo = tempRepo();
  try {
    const base = repo.commit({ 'packages/ai/src/a.ts': 'export const a = 1;\n' });
    repo.write('apps/web/src/a.ts', repo.read('packages/ai/src/a.ts'));
    repo.git(['rm', '-q', 'packages/ai/src/a.ts']);
    const head = repo.commit({});
    const changed = changedFiles(repo.root, base, head);
    expect(changed.sort()).toEqual(['apps/web/src/a.ts', 'packages/ai/src/a.ts']);
    expect(scopeArgs(changed)).toEqual([]);
  } finally {
    repo.remove();
  }
});

test('the selected projects are the names Vitest knows the web app and the tools by', () => {
  const names = ['apps/web/package.json', 'tools/package.json'].map(
    (file) => (JSON.parse(readFileSync(new URL(file, ROOT), 'utf8')) as { name: string }).name,
  );
  expect(names).toEqual(WEB_PROJECTS);
});

// The rule rests on this. Imports are covered by `pnpm lint:boundaries`; this covers paths built to read a file.
test('no package builds a path into apps/', () => {
  const packages = fileURLToPath(new URL('packages/', ROOT));
  const offenders = readdirSync(packages, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes('node_modules'))
    .filter((file) =>
      /(\.\.\/|['"])apps(\/|['"])/.test(readFileSync(`${packages}${file}`, 'utf8')),
    );
  expect(offenders).toEqual([]);
});

test('CI asks for the scope on pull requests only', () => {
  const workflow = readFileSync(new URL('.github/workflows/ci.yml', ROOT), 'utf8');
  expect(workflow).toContain('if [ "$GITHUB_EVENT_NAME" = pull_request ]; then');
  expect(workflow).toContain('node tools/test/scope.ts --base HEAD^1 --head HEAD');
});

test('Coverage skips its run on pull requests only, by the same rule', () => {
  const workflow = readFileSync(new URL('.github/workflows/coverage.yml', ROOT), 'utf8');
  expect(workflow).toContain("if: github.event_name == 'pull_request'");
  expect(workflow).toContain('node tools/test/scope.ts --base HEAD^1 --head HEAD');
  expect(workflow).toContain('fetch-depth: 2');
});
