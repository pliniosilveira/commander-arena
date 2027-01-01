// "Enchanted creature has protection from white. This effect doesn't remove this Aura." (White Ward and the other Wards; CR 702.16a, 702.16d, 704.5m). SYNTHETIC Auras with the real wording,
// played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const aura = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Enchantment — Aura', `Enchant creature\n${text}`, {
    manaCost: '{W}',
    colors: ['W'],
  });
const WHITE_WARD = aura(
  'White Ward',
  "Enchanted creature has protection from white. This effect doesn't remove ~.",
);
const PLAIN_WHITE_WARD = aura('Plain White Ward', 'Enchanted creature has protection from white.');
const BLACK_WARD = aura(
  'Black Ward',
  "Enchanted creature has protection from black. This effect doesn't remove ~.",
);
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const status = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Enchantment — Aura',
      manaCost: '{W}',
      oracleText: `Enchant creature\n${text}`,
    }),
  ).support.status;

const board = (ward: typeof WHITE_WARD) =>
  scenario()
    .seat(0)
    .define(ward)
    .define(BEAR)
    .library(...LIBRARY)
    .battlefield(BEAR.name)
    .battlefield(ward.name, { attachedTo: BEAR.name })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();

describe('what is read', () => {
  test.each([
    "Enchanted creature has protection from green. This effect doesn't remove ~.",
    'Enchanted creature has protection from blue. This effect doesn’t remove ~.',
  ])('%s', (text) => {
    expect(status(text.replaceAll('~', 'this Aura'))).toBe('supported');
  });

  test('the cards are valid', () => {
    expect(validateCard(WHITE_WARD)).toEqual([]);
    expect(validateCard(BLACK_WARD)).toEqual([]);
  });

  test.each([
    "Enchanted creature has protection from white. This effect doesn't remove this Aura.!",
    "Enchanted creature has protection from white. This effect doesn't remove another Aura.",
    "Enchanted creature has protection from white. This effect doesn't remove",
    "Enchanted creature has protection from white. This effect doesn't remove this Aura. Draw a card.",
  ])('%s stays unread', (text) => {
    expect(status(text), text).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('a white Aura giving protection from white stays attached with the exception', () => {
    const g = board(WHITE_WARD);
    g.passAll();
    g.expect.attached(WHITE_WARD.name, BEAR.name);
  });

  test('without the exception the white Aura falls off (CR 704.5m)', () => {
    const g = board(PLAIN_WHITE_WARD);
    g.passAll();
    g.expect.zone(PLAIN_WHITE_WARD.name, 'graveyard', { seat: 0 });
  });

  test('a color the Aura is not is no problem either way', () => {
    const g = board(BLACK_WARD);
    g.passAll();
    g.expect.attached(BLACK_WARD.name, BEAR.name);
  });
});
