// Laboratory Maniac: the REAL Oracle text (the corpus's golden.jsonl, taken from issue 1012) goes through the grammar as a card with no override, is defined in an engine
// scenario and is played through applyAction. Pins: CR 614.1a, 614.11 and 121.6a (a replacement of a draw applies even when the library is empty), CR 104.2b (an effect
// may state that a player wins the game), CR 121.4 and 704.5b (a replaced draw is not an attempt to draw from an empty library). The other lines are SYNTHETIC siblings.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const EMPTY = { kind: 'cardsInLibrary', compare: { cmp: 'atMost', value: 0 } } as const;
const LINE =
  'If you would draw a card while your library has no cards in it, you win the game instead.';

describe('the grammar reads the replacement (CR 614.1a, 614.11, 104.2b)', () => {
  test('the real line: a win in place of a draw while the library is empty', () => {
    expect(readAll(LINE, 'creature').abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'winInsteadOfDraw', while: EMPTY } },
    ]);
  });

  test('without a condition, and the other wording of it (SYNTHETIC)', () => {
    expect(
      readAll('If you would draw a card, you win the game instead.', 'enchantment').abilities,
    ).toEqual([{ kind: 'replacement', replacement: { kind: 'winInsteadOfDraw' } }]);
    const there = LINE.replace(
      'your library has no cards in it',
      'there are no cards in your library',
    );
    expect(readAll(there, 'creature').abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'winInsteadOfDraw', while: EMPTY } },
    ]);
  });

  test('another player, another outcome or more text is dropped, never half read (SYNTHETIC)', () => {
    for (const text of [
      LINE.replace('you win', 'you lose'),
      LINE.replace('If you', 'If an opponent')
        .replace('your library', 'their library')
        .replace('you win', 'they win'),
      `${LINE} Draw a card.`,
    ]) {
      expect(dropped(text, 'creature', []).text).toContain('If ');
    }
  });
});

describe('Laboratory Maniac: the real card', () => {
  const maniac = real('Laboratory Maniac');
  const DRAW3 = 'SYNTHETIC Draw Three Gain Five';

  test('the card is valid and supported', () => {
    expect(validateCard(maniac)).toEqual([]);
  });

  test.each([2, 3, 4] as const)(
    'a draw from an empty library wins the game, in a game of %i seats',
    (seats) => {
      let b = scenario({ seats }).define(maniac).seat(0).hand(DRAW3);
      b = b.battlefield('Island', { count: 3 }).battlefield(maniac.name);
      for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2 | 3).library('Plains', { count: 5 });
      const g = b.build();
      g.act(0).cast(DRAW3, { pay: true });
      g.passAll();
      expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
      g.expect.hasLost(0, false);
      g.expect.noEvent({ kind: 'drewFromEmptyLibrary' });
      g.expect.invariants();
    },
  );

  test('an opponent with a Maniac does not win when I draw from an empty library: I lose', () => {
    const g = scenario({ seats: 3 })
      .define(maniac)
      .seat(0)
      .hand(DRAW3)
      .battlefield('Island', { count: 3 })
      .seat(1)
      .battlefield(maniac.name)
      .library('Plains', { count: 5 })
      .seat(2)
      .library('Plains', { count: 5 })
      .build();
    g.act(0).cast(DRAW3, { pay: true });
    g.passAll();
    g.expect.hasLost(0);
    expect(g.state.result?.kind).not.toBe('win');
  });
});
