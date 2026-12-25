// tools/ai/check-report.ts (issue 627): the engine check of the AI coach lists the legal actions of a reported decision and
// asks the detectors of the blunder rate about the reported move and about this tree's move there. A short game of the hidden
// test decks (fixtures, some cards SYNTHETIC), as in report.test.ts.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CasualAgent, runGame } from '@commander-arena/ai';
import { PARSER_VERSION } from '@commander-arena/cards';
import { ENGINE_VERSION } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { dumbMoveIssue } from '../../apps/web/src/game/ai-report.ts';
import { deckFor, preconById } from '../../apps/web/src/game/precons.ts';

const SCRIPT = fileURLToPath(new URL('./check-report.ts', import.meta.url));
const version = { commit: 'test', date: '', engine: ENGINE_VERSION, parser: PARSER_VERSION };

async function bodyFile(): Promise<string> {
  const run = await runGame(
    {
      seed: 21,
      decks: [deckFor(preconById('white-knights')), deckFor(preconById('swamp-forest'))],
      settings: { freeFirstMulligan: true },
    },
    [new CasualAgent({ seed: 1 }), new CasualAgent({ seed: 2 })],
    { maxTurns: 6, maxActions: 3000 },
  );
  const reported = run.log.findLastIndex((step) => step.seat === 1);
  const issue = await dumbMoveIssue({
    record: {
      seed: 21,
      freeMulligan: true,
      ai: 'casual',
      decks: [
        { name: 'white-knights', hidden: 'white-knights' },
        { name: 'swamp-forest', hidden: 'swamp-forest' },
      ],
      emblems: [],
      actions: run.log,
    },
    reported,
    summary: 'Opponent passes priority.',
    turn: "Opponent's turn 3",
    comment: '',
    version,
  });
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'check-report-')), 'issue.md');
  writeFileSync(file, issue.body);
  return file;
}

const run = (args: readonly string[]): string =>
  execFileSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 120_000 });

test("lists the legal actions, and checks the reported move and this tree's move with the detectors", async () => {
  const file = await bodyFile();
  const options = run(['--body', file, '--options'])
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { index: number; summary: string; action: unknown });
  expect(options.length).toBeGreaterThan(0);
  expect(options[0]).toMatchObject({ index: 0 });
  const text = run(['--body', file]);
  // The reported decision is a priority decision: both answers are judged by the play detector.
  expect(text).toMatch(/^reported: /m);
  expect(text).toMatch(/^this tree now: /m);
  expect(
    text.match(/play that did nothing for the agent: (pass|fine|self-harm|wasted|undecided)/g),
  ).toHaveLength(2);
}, 180_000);
