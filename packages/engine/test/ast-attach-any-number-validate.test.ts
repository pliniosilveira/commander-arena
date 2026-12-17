// Bruna, Light of Alabaster (CR 303.4f, 303.4g, 608.2d, 701.3): "put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand" is a
// `moveToZone` choice of none to all of the Aura cards of both places with `attachTo` `this`. The structure check accepts exactly that shape (the card is SYNTHETIC).
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const put = (over: Partial<Extract<Effect, { kind: 'moveToZone' }>> = {}): Effect =>
  ({
    kind: 'moveToZone',
    objects: {
      kind: 'choose',
      filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
      alsoGraveyard: true,
      anyNumber: true,
      optional: true,
    },
    to: 'battlefield',
    controller: 'you',
    attachTo: { kind: 'this' },
    ...over,
  }) as Effect;

const card = (effect: Effect) => {
  const ability: Ability = {
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
    effect,
  };
  return singleFaceCard({
    name: 'SYNTHETIC Aura Gatherer',
    manaCost: ['3'],
    types: ['creature'],
    subtypes: ['Angel'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [ability],
  });
};

describe('moveToZone.attachTo "this" with a choice of any number from hand and graveyard', () => {
  test('is a valid card', () => {
    expect(validateCard(card(put()))).toEqual([]);
  });

  test('an attach is for a card put onto the battlefield', () => {
    expect(validateCard(card(put({ to: 'hand' }))).length).toBeGreaterThan(0);
  });

  test('any number of cards of the hand alone is still a sacrifice-style choice and is refused', () => {
    const alone = put({
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
        anyNumber: true,
        optional: true,
      },
    });
    expect(validateCard(card(alone)).length).toBeGreaterThan(0);
  });
});
