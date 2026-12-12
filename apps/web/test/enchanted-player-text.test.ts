/**
 * The words of the static abilities of an Aura that enchants a player (Curse of Conformity, CR 303.4m, 205.3m, 613.4b) as pure models: "creatures enchanted player controls", base
 * power and toughness and the loss of every creature type. The abilities are built by hand, so a wording that drifts from the AST fails here. No DOM.
 */
import type { Ability, ObjectFilter } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { lordWordings } from '../src/game/static-text';

const GROUP: ObjectFilter = {
  types: ['creature'],
  notSupertypes: ['legendary'],
  controller: 'enchantedPlayer',
};
const SUBJECT = { kind: 'filter', filter: GROUP } as const;

describe('creatures enchanted player controls', () => {
  test('the base power and toughness and the lost creature types are each said as a card says them', () => {
    const abilities: readonly Ability[] = [
      { kind: 'static', static: { kind: 'setPt', subject: SUBJECT, power: 3, toughness: 3 } },
      { kind: 'static', static: { kind: 'setTypes', subject: SUBJECT, loseCreatureTypes: true } },
    ];
    expect(lordWordings(abilities, { noun: 'enchantment', subtypes: ['Aura', 'Curse'] })).toEqual([
      'Nonlegendary creatures enchanted player controls have base power and toughness 3/3.',
      'Nonlegendary creatures enchanted player controls lose all creature types.',
    ]);
  });
});
