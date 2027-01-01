// "Sacrifice it unless you discard a card at random / a land card / a creature card / a noncreature card" (Balduvian Horde, Fallow Wurm, Hidden Horror, Drekavac): the REAL Oracle text
// of each card goes through the grammar with no override and is played through applyAction. Pins: CR 118.12a (the payer chooses first), CR 701.9 and 701.9b (discarding, at random),
// CR 118.3 (a cost that cannot be paid is not paid, nobody is asked), CR 603.2 (the enters trigger).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const CARDS = {
  'Balduvian Horde': [
    '{2}{R}{R}',
    '3/3',
    'When this creature enters, sacrifice it unless you discard a card at random.',
  ],
  'Fallow Wurm': [
    '{2}{G}',
    '3/3',
    'When this creature enters, sacrifice it unless you discard a land card.',
  ],
  'Hidden Horror': [
    '{1}{B}{B}',
    '4/4',
    'When this creature enters, sacrifice it unless you discard a creature card.',
  ],
  Drekavac: [
    '{3}{B}',
    '3/3',
    'When this creature enters, sacrifice it unless you discard a noncreature card.',
  ],
} as const;

function real(name: keyof typeof CARDS): CardDefinition {
  const [manaCost, pt, oracleText] = CARDS[name];
  const [power, toughness] = pt.split('/') as [string, string];
  const card = syntheticCard({
    name,
    typeLine: 'Creature — Test',
    manaCost,
    oracleText,
    power,
    toughness,
  });
  const parsed = parseOnly(card);
  expect(parsed.support.unparsed, name).toEqual([]);
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

/** Seat 0 casts `name` (paid with basic lands of its color) holding `hand`; the enters trigger asks the question. */
function cast(name: keyof typeof CARDS, hand: readonly string[]) {
  const def = real(name);
  const land =
    name === 'Balduvian Horde' ? 'Mountain' : name === 'Fallow Wurm' ? 'Forest' : 'Swamp';
  const lands = Array.from({ length: 5 }, () => land);
  const g = scenario()
    .define(def)
    .seat(0)
    .hand(def.name, ...hand)
    .battlefield(...lands)
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(def.name, { pay: true });
  // The creature resolves, then its enters trigger does.
  for (let i = 0; i < 4; i++) g.pass();
  return g;
}

describe('sacrifice it unless you discard ...', () => {
  test('a card at random: one card goes, nobody chooses (CR 701.9b)', () => {
    const g = cast('Balduvian Horde', ['Grizzly Bears', 'Grizzly Bears']);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone('Balduvian Horde', 'battlefield', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.expect.invariants();
  });

  test('a card at random is the same card when the game is replayed (seeded generator)', () => {
    const run = () => {
      const g = cast('Balduvian Horde', ['Grizzly Bears', 'Forest', 'Island']);
      g.act(0).accept();
      return g.state.seats[0]?.hand;
    };
    expect(run()).toEqual(run());
    expect(run()).toHaveLength(2);
  });

  test('a card at random, declined: it is sacrificed and the hand is kept', () => {
    const g = cast('Balduvian Horde', ['Grizzly Bears']);
    g.act(0).decline();
    g.expect.zone('Balduvian Horde', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('a card at random with an empty hand: nobody is asked, it is sacrificed (CR 118.3)', () => {
    const g = cast('Balduvian Horde', []);
    g.expect.zone('Balduvian Horde', 'graveyard', { seat: 0 });
  });

  test('a land card: only a land of the hand can be discarded (CR 701.9)', () => {
    const g = cast('Fallow Wurm', ['Grizzly Bears', 'Forest']);
    g.act(0).accept();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Fallow Wurm', 'battlefield', { seat: 0 });
  });

  test('a land card with no land in hand: cannot pay, so it is sacrificed (CR 118.3)', () => {
    const g = cast('Fallow Wurm', ['Grizzly Bears']);
    g.expect.zone('Fallow Wurm', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('a creature card, and a noncreature card', () => {
    const a = cast('Hidden Horror', ['Grizzly Bears', 'Forest']);
    a.act(0).accept();
    a.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    a.expect.zone('Forest', 'hand', { seat: 0 });
    const b = cast('Drekavac', ['Grizzly Bears', 'Forest']);
    b.act(0).accept();
    b.expect.zone('Forest', 'graveyard', { seat: 0 });
    b.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });
});

describe('what stays unread', () => {
  test('a type the grammar has no word for', () => {
    const card = syntheticCard({
      name: 'SYNTHETIC Wurm',
      typeLine: 'Creature — Wurm',
      manaCost: '{2}{G}',
      oracleText: 'When this creature enters, sacrifice it unless you discard a planeswalker card.',
      power: '3',
      toughness: '3',
    });
    expect(parseOnly(card).support.status).toBe('unsupported');
  });
});
