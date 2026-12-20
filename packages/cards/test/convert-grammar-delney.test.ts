// "If a triggered ability of a creature you control with power 2 or less triggers, that ability triggers an additional time." (Delney, Streetwise Lookout). The REAL Oracle text (the
// golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 603.2d (an ability that triggers an additional time),
// the card's rulings (power is read as the ability triggers; two Delneys make it trigger three times; a creature with power 3 or greater is not doubled). The other creatures are
// SYNTHETIC.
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

const DELNEY = real('Delney, Streetwise Lookout');
const small = (name: string, power: string) =>
  parsed(name, 'Creature — Human Citizen', 'When this creature enters, you gain 1 life.', {
    manaCost: '{W}',
    power,
    toughness: '1',
    colors: ['W'],
  });
const SMALL = small('SYNTHETIC DL Small Greeter', '2');
const BIG = small('SYNTHETIC DL Big Greeter', '3');
const DYING = parsed(
  'SYNTHETIC DL Dying Greeter',
  'Creature — Human Citizen',
  'When this creature dies, you gain 1 life.',
  { manaCost: '{W}', power: '1', toughness: '1', colors: ['W'] },
);
// A nonlegendary SYNTHETIC creature with Delney's line, so two doublers can be on the battlefield (the card's ruling: two make it trigger three times) without the legend rule.
const LOOKOUT = parsed(
  'SYNTHETIC DL Lookout',
  'Creature — Human Scout',
  'If a triggered ability of a creature you control with power 2 or less triggers, that ability triggers an additional time.',
  { manaCost: '{2}{W}', power: '2', toughness: '2', colors: ['W'] },
);
const LIB = Array.from({ length: 10 }, () => 'Plains');

function board(delneys: number, cast: CardDefinition, seat: 0 | 1 = 0) {
  let b = scenario({ seats: 2 })
    .define(DELNEY)
    .define(LOOKOUT)
    .define(cast)
    .seat(0)
    .library(...LIB);
  if (delneys >= 1) b = b.battlefield(DELNEY.name);
  if (delneys >= 2) b = b.battlefield(LOOKOUT.name);
  b = b.hand(...(seat === 0 ? [cast.name] : [])).battlefield('Plains', { count: 2 });
  b = b
    .seat(1)
    .library(...LIB)
    .hand(...(seat === 1 ? [cast.name] : []))
    .battlefield('Plains', { count: 2 });
  return b.at('precombatMain', { active: seat, turn: 3 }).build();
}

/** Casts `card` from `seat`'s hand and resolves it and every trigger: the life `seat` gained. */
function gained(delneys: number, card: CardDefinition, seat: 0 | 1 = 0): number {
  const g = board(delneys, card, seat);
  const before = g.state.seats[seat]?.life ?? 0;
  g.act(seat).cast(card.name).pay();
  for (let i = 0; i < 6; i += 1) g.passAll();
  g.expect.invariants();
  return (g.state.seats[seat]?.life ?? 0) - before;
}

describe('Delney, Streetwise Lookout: triggers of your creatures with power 2 or less trigger an additional time', () => {
  test('the card is valid and names the creatures of its controller with power 2 or less', () => {
    expect(validateCard(DELNEY)).toEqual([]);
    expect(DELNEY.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'doubleTriggers',
        subject: {
          kind: 'filter',
          filter: { controller: 'you', types: ['creature'], power: { cmp: 'atMost', value: 2 } },
        },
      },
    });
  });

  test('without Delney the enters trigger of a 2-power creature gains 1 life; with it, 2; with a second doubler, 3', () => {
    expect(gained(0, SMALL)).toBe(1);
    expect(gained(1, SMALL)).toBe(2);
    expect(gained(2, SMALL)).toBe(3);
  });

  test('a creature with power 3 is not doubled', () => {
    expect(gained(1, BIG)).toBe(1);
  });

  test('a creature of an opponent is not doubled', () => {
    expect(gained(1, SMALL, 1)).toBe(1);
  });

  test('a dies trigger of a small creature triggers an additional time (its last-known power)', () => {
    const g = scenario({ seats: 2 })
      .define(DELNEY)
      .define(DYING)
      .seat(0)
      .library(...LIB)
      .battlefield(DELNEY.name)
      .battlefield(DYING.name)
      .seat(1)
      .library(...LIB)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    const before = g.state.seats[0]?.life ?? 0;
    g.act(1)
      .cast('Lightning Bolt', { targets: [{ name: DYING.name, seat: 0 }] })
      .pay();
    for (let i = 0; i < 4; i += 1) g.passAll();
    expect((g.state.seats[0]?.life ?? 0) - before).toBe(2);
    g.expect.invariants();
  });

  test('"power 2 or greater" is not read', () => {
    expect(
      dropped(
        'If a triggered ability of a creature you control with power 2 or greater triggers, that ability triggers an additional time.',
        'enchantment',
      ).text,
    ).toMatch(/greater/);
  });
});
