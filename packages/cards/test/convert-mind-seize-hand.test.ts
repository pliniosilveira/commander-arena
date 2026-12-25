// Arcane Melee, Price of Knowledge, Viseling, Urza's Factory and Skyscribing (issue 239, Mind Seize). The REAL Oracle texts (the golden corpus) go through the grammar with no override
// and are played at a table of three seats; the other cards are SYNTHETIC but for the basic lands and Grizzly Bears. Pins: CR 118.7a, 601.2f (cost reduction of every player, colored mana
// untouched), CR 402.2, 514.1 (maximum hand size), CR 120.3, 608.2c (damage to the player whose upkeep it is, counted as it resolves), CR 702.57a-b (forecast).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { createRng, determinize, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const MELEE = real('Arcane Melee');
const PRICE = real('Price of Knowledge');
const VISELING = real('Viseling');
const FACTORY = real("Urza's Factory");
const SKY = real('Skyscribing');
const CREATURE = parsed('SYNTHETIC Wall', 'Creature — Wall', '', {
  manaCost: '{2}{U}',
  power: '1',
  toughness: '1',
});
const INSTANT = parsed('SYNTHETIC Insight', 'Instant', 'Draw a card.', { manaCost: '{2}{U}' });
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of [MELEE, PRICE, VISELING, FACTORY, SKY, INSTANT, CREATURE]) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of [MELEE, PRICE, VISELING, FACTORY, SKY]) {
    expect(validateCard(card)).toEqual([]);
  }
});

describe('Arcane Melee', () => {
  test("every player's instants cost {2} less, and no creature spell does", () => {
    const g = base()
      .seat(0)
      .battlefield(MELEE.name)
      .seat(2)
      .battlefield('Island')
      .hand(INSTANT.name, CREATURE.name)
      .at('precombatMain', { active: 2, turn: 3 })
      .build();
    g.expect.illegal(2, { cast: CREATURE.name });
    g.expect.legal(2, { cast: INSTANT.name });
  });

  test('the colored mana is not reduced', () => {
    const g = base()
      .seat(0)
      .battlefield(MELEE.name)
      .seat(1)
      .battlefield('Mountain')
      .hand(INSTANT.name)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.expect.illegal(1, { cast: INSTANT.name });
  });
});

describe('Price of Knowledge', () => {
  const TEN = Array.from({ length: 10 }, () => 'Plains');

  test("each opponent is dealt their own hand size at their upkeep, not the controller's", () => {
    const g = base()
      .seat(0)
      .battlefield(PRICE.name)
      .hand('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .hand('Plains', 'Plains', 'Plains')
      .seat(2)
      .hand('Plains')
      .at('end', { active: 0, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
    g.advanceTo('end');
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.life(2, 39);
    g.expect.life(1, 37);
  });

  test('no player discards at cleanup, the opponents included', () => {
    const g = base()
      .seat(0)
      .battlefield(PRICE.name)
      .seat(1)
      .hand(...TEN)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.expect.handSize(1, 10);
  });
});

describe('Viseling', () => {
  test('the damage is the hand size minus 4, never below 0', () => {
    const g = base()
      .seat(0)
      .battlefield(VISELING.name)
      .seat(1)
      .hand('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(2)
      .hand('Plains', 'Plains', 'Plains')
      .at('end', { active: 0, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.life(1, 38);
    g.advanceTo('end');
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.life(2, 40);
  });
});

describe("Urza's Factory", () => {
  test('{7}, {T}: a 2/2 colorless Assembly-Worker artifact creature token', () => {
    const g = base()
      .seat(0)
      .battlefield(
        FACTORY.name,
        'Plains',
        'Plains',
        'Plains',
        'Plains',
        'Plains',
        'Plains',
        'Plains',
      )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(FACTORY.name, { pay: true });
    g.passAll();
    g.expect.pt('Assembly-Worker', 2, 2);
  });
});

describe('Skyscribing', () => {
  const game = (step: 'upkeep' | 'precombatMain', active: 0 | 1) =>
    base()
      .seat(0)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .hand(SKY.name)
      .at(step, { active, turn: 3 })
      .build();

  test('each player draws X cards', () => {
    const g = game('precombatMain', 0);
    g.act(0).cast(SKY.name, { x: 2, pay: true });
    g.passAll();
    for (const seat of [0, 1, 2] as const) g.expect.handSize(seat, 2);
  });

  test('forecast: each player draws a card, once a turn, only during your upkeep', () => {
    const g = game('upkeep', 0);
    g.act(0).activate(SKY.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
    g.expect.illegal(0, { activate: SKY.name });
    game('precombatMain', 0).expect.illegal(0, { activate: SKY.name });
    game('upkeep', 1).expect.illegal(0, { activate: SKY.name });
  });

  test('forecast: the card stays revealed to the other players until the upkeep ends (CR 702.57b)', () => {
    const g = game('upkeep', 0);
    g.act(0).activate(SKY.name, { pay: true });
    for (const seat of [1, 2] as const) {
      const shown = getView(g.state, seat).seats[0]?.shownCards ?? [];
      expect(shown.map((o) => o.name)).toEqual([SKY.name]);
    }
    expect(getView(g.state, 0).seats[0]?.shownCards).toBeUndefined();
    // A sampled game for another seat keeps the shown card where it is: the card is known to everyone, so it is never dealt anew.
    const at = g.state.seats[0]?.hand.find((id) => g.state.objects[id]?.shownInHand === true) ?? '';
    for (let seed = 1; seed <= 20; seed += 1) {
      const sample = determinize(g.state, 1, createRng(seed));
      expect(sample.objects[at as never]?.card).toBe(g.state.objects[at as never]?.card);
    }
    g.passAll();
    expect(getView(g.state, 1).seats[0]?.shownCards).toHaveLength(1);
    g.advanceTo('precombatMain');
    expect(getView(g.state, 1).seats[0]?.shownCards).toBeUndefined();
  });
});
