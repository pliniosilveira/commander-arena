// Printlifter Ooze (deck support, gap group 12; CR 111.4, 614.1c, 122.6, 701.40b): the REAL card of the owner's golden corpus read through the grammar only. "The token enters with X
// +1/+1 counters on it, where X is the number of other creatures you control" is a replacement ability of the 0/0 token itself: the counters are there as it enters (a 0/0 does not
// die), X is counted without the token, and only the controller's own creatures are counted, whatever the number of opponents.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Printlifter Ooze');
if (golden === undefined) throw new Error('Printlifter Ooze is not in the golden corpus');
const OOZE = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = 'Printlifter Ooze';
const BEAR = 'Grizzly Bears';

describe('Printlifter Ooze is read', () => {
  test('supported, nothing unparsed, and valid', () => {
    expect(OOZE.support.status).toBe('supported');
    expect(OOZE.support.unparsed).toEqual([]);
    expect(validateCard(OOZE.definition)).toEqual([]);
  });

  test('the token has trample and enters with +1/+1 counters, as its own replacement', () => {
    const text = JSON.stringify(OOZE.definition.faces[0]?.abilities ?? []);
    expect(text).toContain('"kind":"entersWithCounters"');
    expect(text).toContain('"counter":"+1/+1"');
    expect(text).toContain('trample');
  });
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .define(OOZE.definition)
    .seat(0)
    .library('Forest', { count: 6 })
    .battlefield(NAME, { faceDown: 'disguise' })
    .battlefield(BEAR, { count: 2 })
    .battlefield('Forest', { count: 4 })
    .seat(1)
    .library('Forest', { count: 6 })
    .battlefield(BEAR, { count: 3 });
  if (seats === 3) b = b.seat(2).library('Forest', { count: 6 }).battlefield(BEAR, { count: 5 });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('the token enters with the counters (CR 614.1c, 122.6)', () => {
  test.each([2, 3] as const)(
    'turning it face up makes a token with X counters, X the other creatures you control, with %i seats',
    (seats) => {
      const g = game(seats);
      g.act(0).turnFaceUp(NAME, { pay: true });
      g.passAll();
      // The Ooze itself (now face up) and two Bears are mine: the token is not counted, and no opponent's creature is.
      g.expect.counters('Ooze', { '+1/+1': 3 });
      g.expect.pt('Ooze', 3, 3);
      g.expect.derived('Ooze', { keywords: ['trample'] });
      g.expect.invariants();
    },
  );
});
