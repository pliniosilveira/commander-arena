// Validation of what "creatures enchanted player controls" needs (Curse of Conformity, Curse of Clinging Webs): the filter controller `enchantedPlayer` belongs to an Aura that
// enchants a player (CR 303.4m), and the static `setTypes` with `loseCreatureTypes` (CR 205.3m, 613.1d) stands alone for a group. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  type ObjectFilter,
  type StaticEffect,
  validateCard,
} from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const ENCHANT_PLAYER: Ability = {
  kind: 'keyword',
  keyword: { kind: 'enchant', filter: {}, player: true },
};
const GROUP: ObjectFilter = { types: ['creature'], controller: 'enchantedPlayer' };
const SUBJECT = { kind: 'filter', filter: GROUP } as const;

const aura = (...abilities: Ability[]): CardDefinition =>
  singleFaceCard({
    name: 'SYNTHETIC Curse Probe',
    manaCost: ['1'],
    types: ['enchantment'],
    subtypes: ['Aura', 'Curse'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
  });

const staticAbility = (s: StaticEffect): Ability => ({ kind: 'static', static: s });
const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

describe("controller 'enchantedPlayer' (CR 303.4m)", () => {
  test('an Aura that enchants a player may name the creatures that player controls', () => {
    const card = aura(
      ENCHANT_PLAYER,
      staticAbility({ kind: 'setPt', subject: SUBJECT, power: 3, toughness: 3 }),
    );
    expect(validateCard(card)).toEqual([]);
  });

  test('an Aura that enchants a permanent, or a card that is no Aura, may not', () => {
    const ability = staticAbility({ kind: 'setPt', subject: SUBJECT, power: 3, toughness: 3 });
    const creatureAura = aura(
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      ability,
    );
    expect(messages(creatureAura).join('\n')).toContain('needs an Aura that enchants a player');
    const plain = singleFaceCard({
      name: 'SYNTHETIC Plain Probe',
      manaCost: ['1'],
      types: ['enchantment'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      abilities: [ability],
    });
    expect(messages(plain).join('\n')).toContain('needs an Aura that enchants a player');
  });
});

describe('static setTypes with loseCreatureTypes (CR 205.3m, 613.1d)', () => {
  const lose = (extra: Record<string, unknown> = {}, subject: unknown = SUBJECT): CardDefinition =>
    aura(
      ENCHANT_PLAYER,
      staticAbility({ kind: 'setTypes', subject, loseCreatureTypes: true, ...extra } as never),
    );

  test('a group loses its creature types', () => {
    expect(validateCard(lose())).toEqual([]);
  });

  test('it stands alone: no types, subtypes or additive, and a group for a subject', () => {
    expect(messages(lose({ subtypes: ['Elf'] })).join('\n')).toContain('loseCreatureTypes');
    expect(messages(lose({ types: ['creature'] })).join('\n')).toContain('loseCreatureTypes');
    expect(messages(lose({ additive: true })).join('\n')).toContain('loseCreatureTypes');
    expect(messages(lose({}, { kind: 'this' })).join('\n')).toContain('loseCreatureTypes');
  });
});
