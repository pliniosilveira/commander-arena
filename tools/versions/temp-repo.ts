// A throwaway git repository for the tests of `bump.ts` and `guard.ts`, with the user's own git
// configuration (signing, hooks, default branch) left out.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CONFIG = [
  '-c',
  'user.name=test',
  '-c',
  'user.email=test@example.invalid',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'init.defaultBranch=main',
];

export interface TempRepo {
  readonly root: string;
  git(args: readonly string[]): string;
  write(file: string, text: string): void;
  read(file: string): string;
  /** Writes the files and commits them; returns the new commit. */
  commit(files: Readonly<Record<string, string>>, message?: string): string;
  remove(): void;
}

export function tempRepo(): TempRepo {
  const root = mkdtempSync(path.join(tmpdir(), 'versions-'));
  const git = (args: readonly string[]) =>
    execFileSync('git', [...CONFIG, ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    });
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  git(['init', '-q']);
  return {
    root,
    git,
    write,
    read: (file) => readFileSync(path.join(root, file), 'utf8'),
    commit(files, message = 'change') {
      for (const [file, text] of Object.entries(files)) write(file, text);
      git(['add', '--all']);
      git(['commit', '-q', '-m', message]);
      return git(['rev-parse', 'HEAD']).trim();
    },
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}
