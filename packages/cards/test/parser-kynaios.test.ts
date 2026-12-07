// Issue 140 (20 Ways to Win): Kynaios and Tiro of Meletis, read through the whole pipeline: "At the beginning of your end step, draw a card. Each player may put a land card from their hand onto
// the battlefield, then each opponent who didn't draws a card." The line is the real Oracle text; the near misses are what the grammar must not read. The engine runs what is lowered in
// convert-grammar-engine-kynaios.test.ts (CR 101.4, 608.2d, 603.6a, 608.2c).
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const body = (second: string) => `At the beginning of your end step, draw a card. ${second}`;
const LINE = body(
  "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card.",
);

describe('Kynaios and Tiro of Meletis', () => {
  test('the real text reads completely, as a put for each player and a draw for each opponent who did not', () => {
    const parsed = readAll(LINE, 'creature');
    expect(JSON.stringify(parsed.abilities)).toContain('"kind":"eachPlayerMayPutFromHand"');
    expect(JSON.stringify(parsed.abilities)).toContain(
      '"player":{"kind":"actedThisWay","act":"put","didnt":true,"of":{"kind":"eachOpponent"}}',
    );
  });
});

describe('near misses are not read (never guessed)', () => {
  test.each([
    "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws two cards.",
    "Each opponent may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card.",
    "Each player may put a land card from their hand onto the battlefield, then each player who didn't draws a card.",
    "Each player may put an instant card from their hand onto the battlefield, then each opponent who didn't draws a card.",
    "Each player may put a land card from their hand onto the battlefield tapped, then each opponent who didn't draws a card.",
  ])('%s', (line) => {
    expect(read(body(line), 'creature').unparsed).not.toEqual([]);
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  test('without effect:eachPlayerMayPutFromHand', () => {
    const missing = withoutFeature('effect:eachPlayerMayPutFromHand', LINE, 'creature');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('effect:eachPlayerMayPutFromHand');
  });

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('effect:eachPlayerMayPutFromHand');
    try {
      expect(read(LINE, 'creature').abilities).toEqual([]);
      expect(dropped(LINE, 'creature')).toMatchObject({ reason: 'notRunnable' });
    } finally {
      BLOCKED.clear();
    }
  });

  test('the feature is declared', () => {
    expect(DECLARED_NEEDS).toContain('effect:eachPlayerMayPutFromHand');
  });
});
