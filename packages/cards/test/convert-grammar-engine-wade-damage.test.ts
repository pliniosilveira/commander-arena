// The Wade into Battle deck (issue 213), damage group: the REAL Oracle text of Meteor Blast, Disaster Radius, Breath of Darigaaz and Desolation Giant (the corpus's golden.jsonl, taken
// from the issue) goes through the grammar as a card with no override and is played through applyAction at a table of three seats, so "each player" and "your opponents" are read for every
// one. Pins: CR 601.2b-c (X is announced, then exactly X targets are chosen, none twice, CR 115.3), CR 608.2b (an illegal target is not affected, the others are), CR 702.33d (a
// kicked spell or permanent), CR 701.20a and 608.2h (the revealed card's mana value), CR 120.2 (damage).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2, mana value 2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const ANGEL = 'Serra Angel'; // 4/4 flying, mana value 5
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const meteor = real('Meteor Blast');
const radius = real('Disaster Radius');
const breath = real('Breath of Darigaaz');
const giant = real('Desolation Giant');

test.each([meteor, radius, breath, giant])('$name is valid', (card) => {
  expect(validateCard(card)).toEqual([]);
});

/** Three seats: seat 0 casts with `lands` of the kinds given; seats 1 and 2 have creatures. */
function table(card: CardDefinition, lands: readonly string[], hand: readonly string[] = []) {
  return scenario({ seats: 3 })
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(...lands)
    .battlefield(BEARS, { label: 'mine' })
    .hand(card.name, ...hand)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(SPIDER, { label: 'a1' })
    .battlefield(ANGEL, { label: 'a2' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ELVES, { label: 'b1' })
    .at('precombatMain', { active: 0 })
    .build();
}

const mountains = (n: number) => Array.from({ length: n }, () => 'Mountain');

describe('Meteor Blast: 4 damage to each of X targets', () => {
  test('X = 3: a creature of each opponent and a player take 4 each', () => {
    const g = table(meteor, mountains(6));
    g.act(0).cast(meteor.name, { x: 3, targets: ['a1', 'b1', { player: 2 }], pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('exactly X: fewer targets than X, or one named twice, is refused', () => {
    const g = table(meteor, mountains(6));
    expect(() => g.act(0).cast(meteor.name, { x: 2, targets: ['a1'], pay: true })).toThrow();
    const h = table(meteor, mountains(6));
    expect(() => h.act(0).cast(meteor.name, { x: 2, targets: ['a1', 'a1'], pay: true })).toThrow();
  });

  test('a target that left is not affected and the others take the damage', () => {
    const g = scenario({ seats: 3 })
      .define(meteor)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(...mountains(5))
      .hand(meteor.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(meteor.name, { x: 2, targets: ['b1', { player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.life(1, 36);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});

describe('Disaster Radius: X damage to each creature your opponents control, X the revealed card', () => {
  test('a revealed Serra Angel (mana value 5) deals 5 to every creature of every opponent, none to its own', () => {
    const g = table(radius, mountains(7), [ANGEL]);
    g.act(0).cast(radius.name, { pay: true });
    g.act(0).chooseCards(ANGEL);
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a revealed Grizzly Bears deals 2', () => {
    const g = table(radius, mountains(7), [BEARS]);
    g.act(0).cast(radius.name, { pay: true });
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.damage('a1', 2);
    g.expect.damage('a2', 2);
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('it cannot be cast with no creature card to reveal', () => {
    const g = table(radius, mountains(7));
    g.expect.illegal(0, { cast: radius.name });
  });
});

describe('Breath of Darigaaz: 1 damage, or 4 if kicked, to each creature without flying and each player', () => {
  test('not kicked: 1 to every creature without flying and to every player', () => {
    const g = table(breath, mountains(2));
    g.act(0).cast(breath.name, { kicked: false, pay: true });
    g.passAll();
    g.expect.damage('a1', 1);
    g.expect.damage('a2', 0);
    g.expect.damage('mine', 1);
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.life(0, 39);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('kicked: 4 instead of 1, not as well as it', () => {
    const g = table(breath, mountains(4));
    g.act(0).cast(breath.name, { kicked: true, pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.damage('a2', 0);
    g.expect.life(0, 36);
    g.expect.life(1, 36);
    g.expect.life(2, 36);
    g.expect.invariants();
  });
});

describe('Desolation Giant: destroys your other creatures, or all other creatures if kicked', () => {
  const lands = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Plains', 'Plains'];

  test('not kicked: only the caster creatures other than the Giant', () => {
    const g = table(giant, lands);
    g.act(0).cast(giant.name, { kicked: false, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(giant.name, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('kicked: every other creature of every player', () => {
    const g = table(giant, lands);
    g.act(0).cast(giant.name, { kicked: true, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(giant.name, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });
});
