// The shapes of two AST fields (Wiretapping and Witness Protection, issue 1164): the `drawn` trigger's `firstInDrawStep` (CR 504.1, 121.1: only the first draw the player
// makes in their draw step) and the static `setTypes`'s `name` (CR 612.8: the object loses any names it had and has only this one). Every card here is SYNTHETIC; the
// cards package plays the real cards through applyAction.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, isFeatureSupported, validateCard } from '../src/index';

const enchantment = (ability: Ability, aura = false): CardDefinition =>
  singleFace({
    name: 'SYNTHETIC Shape Check',
    manaCost: ['U'],
    types: ['enchantment'],
    ...(aura ? { subtypes: ['Aura'] } : {}),
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: '',
    abilities: aura
      ? [
          { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
          ability,
        ]
      : [ability],
  });

const drawn = (trigger: Record<string, unknown>): CardDefinition =>
  enchantment({
    kind: 'triggered',
    trigger: { kind: 'drawn', who: 'you', ...trigger },
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  } as Ability);

const named = (fields: Record<string, unknown>): CardDefinition =>
  enchantment(
    {
      kind: 'static',
      static: { kind: 'setTypes', subject: { kind: 'attached' }, ...fields },
    } as Ability,
    true,
  );

describe('firstInDrawStep', () => {
  test('is supported and valid alone', () => {
    expect(isFeatureSupported('trigger:drawnFirstInDrawStep')).toBe(true);
    expect(validateCard(drawn({ firstInDrawStep: true }))).toEqual([]);
  });

  test('is true when present, and goes with neither nth nor exceptFirstInDrawStep', () => {
    expect(validateCard(drawn({ firstInDrawStep: false }))).not.toEqual([]);
    expect(validateCard(drawn({ firstInDrawStep: true, nth: 1 }))).not.toEqual([]);
    expect(validateCard(drawn({ firstInDrawStep: true, exceptFirstInDrawStep: true }))).not.toEqual(
      [],
    );
  });
});

describe('a static setTypes with a name', () => {
  test('is supported and valid with the card types that replace the old ones', () => {
    expect(isFeatureSupported('static:setTypesName')).toBe(true);
    expect(
      validateCard(named({ types: ['creature'], subtypes: ['Citizen'], name: 'Some Name' })),
    ).toEqual([]);
  });

  test('needs a non-empty name, card types and no additive', () => {
    expect(validateCard(named({ types: ['creature'], name: '' }))).not.toEqual([]);
    expect(validateCard(named({ subtypes: ['Citizen'], name: 'Some Name' }))).not.toEqual([]);
    expect(
      validateCard(named({ types: ['creature'], additive: true, name: 'Some Name' })),
    ).not.toEqual([]);
  });
});
