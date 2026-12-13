// The AST pieces of Jaya Ballard (CR 106.6, 601.2a, 614.1a, 114.4): mana an effect adds that only spells of some card types can spend, and the unlimited permission to cast from the
// graveyard that an emblem has. Cards are SYNTHETIC. Pins what `validateCard` accepts and refuses.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const sorcery = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Jaya Pieces',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC fixture.',
    spell: { effect },
  });

const addMana = (spendOnly: object): Effect =>
  ({ kind: 'addMana', mana: { kind: 'fixed', mana: ['R', 'R', 'R'], spendOnly } }) as Effect;

const emblem = (permission: object): Effect =>
  ({
    kind: 'createEmblem',
    text: 'SYNTHETIC',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'playFromGraveyardOnceEachTurn',
          cast: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
          ...permission,
        },
      },
    ],
  }) as Effect;

describe('spendOnly of an addMana effect', () => {
  test('the card types the spell must have one of are valid', () => {
    expect(validateCard(sorcery(addMana({ types: ['instant', 'sorcery'] })))).toEqual([]);
  });

  test('the card types the spell must not have are still valid', () => {
    expect(validateCard(sorcery(addMana({ notTypes: ['creature'] })))).toEqual([]);
  });

  test.each([
    ['both lists', { types: ['instant'], notTypes: ['creature'] }],
    ['an empty list', { types: [] }],
    ['a creature type', { subtypes: ['Angel'] }],
    ['an unknown card type', { types: ['spell'] }],
  ])('is refused: %s', (_name, only) => {
    expect(validateCard(sorcery(addMana(only))).length).toBeGreaterThan(0);
  });
});

describe('the emblem permission to cast from the graveyard with no limit', () => {
  test('unlimited with the exile rider is valid', () => {
    expect(validateCard(sorcery(emblem({ unlimited: true, exileInstead: true })))).toEqual([]);
  });

  test.each([
    ['with a land play', { unlimited: true, land: true }],
    ['with an extra cost', { unlimited: true, exileOthers: 2 }],
    ['that is not true', { unlimited: false }],
  ])('is refused: %s', (_name, permission) => {
    expect(validateCard(sorcery(emblem(permission))).length).toBeGreaterThan(0);
  });
});
