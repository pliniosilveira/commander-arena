// "At the beginning of your upkeep and whenever you cast a white spell, put a charge counter on ~." (Shrine of Loyal Legions, Shrine of Burning Rage, Shrine of Piercing Vision, Shrine of
// Boundless Growth, Shrine of Limitless Power; CR 603.2c, 503.1a, 601.2i): one ability that two events cause. SYNTHETIC cards with the real wording, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const SHRINE = parsed(
  'SYNTHETIC Charge Shrine',
  'Artifact',
  'At the beginning of your upkeep and whenever you cast a white spell, put a charge counter on ~.',
  { manaCost: '{3}' },
);
const WHITE = parsed('SYNTHETIC White Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});
const BLUE = parsed('SYNTHETIC Blue Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{U}',
  colors: ['U'],
  power: '1',
  toughness: '1',
});

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe('the card is valid', () => {
  test('the Shrine passes the card validator', () => {
    expect(validateCard(SHRINE)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'At the beginning of your upkeep and whenever you cast a white spell and whenever you cast a blue spell, put a charge counter on ~.',
    'At the beginning of your upkeep or whenever you cast a white spell, put a charge counter on ~.',
    'At the beginning of your end step and whenever you cast a white spell, put a charge counter on ~.',
    'At the beginning of your upkeep and at the beginning of your end step, put a charge counter on ~.',
  ])('%s', (text) => {
    const card = syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Artifact',
      manaCost: '{3}',
      oracleText: text.replaceAll('~', 'SYNTHETIC X'),
    });
    expect(parseOnly(card).support.status, text).not.toBe('supported');
  });
});

describe('in a game', () => {
  const board = (opponentsTurn = false) =>
    scenario()
      .define(SHRINE)
      .define(WHITE)
      .define(BLUE)
      .seat(0)
      .library(...LIBRARY)
      .hand(WHITE.name, BLUE.name)
      .battlefield(SHRINE.name)
      .battlefield('Plains')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', opponentsTurn ? { active: 1, turn: 4 } : { active: 0, turn: 3 })
      .build();

  test('at the beginning of your upkeep it gets a counter', () => {
    const g = board(true);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.counters({ name: SHRINE.name, zone: 'battlefield', seat: 0 }, { charge: 1 });
  });

  test('casting a white spell gets a counter', () => {
    const g = board();
    g.act(0).cast(WHITE.name, { pay: true });
    g.passAll();
    g.expect.counters({ name: SHRINE.name, zone: 'battlefield', seat: 0 }, { charge: 1 });
  });

  test('casting a blue spell does not', () => {
    const g = board();
    g.act(0).cast(BLUE.name, { pay: true });
    g.passAll();
    g.expect.counters({ name: SHRINE.name, zone: 'battlefield', seat: 0 }, {});
  });
});
