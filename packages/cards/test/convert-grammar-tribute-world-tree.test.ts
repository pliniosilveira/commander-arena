// "Whenever a creature you control enters, draw a card if its power is 3 or greater. Otherwise, put two +1/+1 counters on it." (Tribute to the World Tree). The REAL Oracle text (the golden
// corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 603.6a (an enters trigger), CR 608.2c (the test is made as the
// instruction comes up, not as an intervening "if"), CR 208.1 (power), CR 122.1 (counters). The creatures are SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TRIBUTE = real('Tribute to the World Tree');
const vanilla = (name: string, power: string) =>
  parsed(name, 'Creature — Elf', '', { manaCost: '{G}', power, toughness: '1', colors: ['G'] });
const SMALL = vanilla('SYNTHETIC TW Sprout', '2');
const BIG = vanilla('SYNTHETIC TW Oak', '3');
const LIB = Array.from({ length: 10 }, () => 'Forest');

function cast(card: CardDefinition, seat: 0 | 1 = 0) {
  const g = scenario({ seats: 2 })
    .define(TRIBUTE)
    .define(card)
    .seat(0)
    .library(...LIB)
    .battlefield(TRIBUTE.name)
    .hand(...(seat === 0 ? [card.name] : []))
    .battlefield('Forest')
    .seat(1)
    .library(...LIB)
    .hand(...(seat === 1 ? [card.name] : []))
    .battlefield('Forest')
    .at('precombatMain', { active: seat, turn: 3 })
    .build();
  const hand = g.state.seats[0]?.hand.length ?? 0;
  g.act(seat).cast(card.name, { pay: true });
  g.passAll();
  g.passAll();
  g.expect.invariants();
  // The creature cast from seat 0's hand is not a card drawn.
  return { g, drawn: (g.state.seats[0]?.hand.length ?? 0) - hand + (seat === 0 ? 1 : 0) };
}

describe('Tribute to the World Tree: draw for a creature with power 3 or greater, otherwise two counters on it', () => {
  test('the card is valid', () => {
    expect(validateCard(TRIBUTE)).toEqual([]);
  });

  test('a 3-power creature entering draws a card and gets no counter', () => {
    const { g, drawn } = cast(BIG);
    expect(drawn).toBe(1);
    g.expect.counters(BIG.name, {});
  });

  test('a 2-power creature entering gets two +1/+1 counters and draws nothing', () => {
    const { g, drawn } = cast(SMALL);
    expect(drawn).toBe(0);
    g.expect.counters(SMALL.name, { '+1/+1': 2 });
  });

  test("an opponent's creature does nothing", () => {
    const { g, drawn } = cast(BIG, 1);
    expect(drawn).toBe(0);
    g.expect.counters(BIG.name, {});
  });

  test('"its" after an instruction with a target is not read', () => {
    expect(
      dropped(
        'Whenever a creature you control enters, put a +1/+1 counter on target creature if its power is 2 or less.',
        'enchantment',
      ).text,
    ).toMatch(/its power/);
  });
});
