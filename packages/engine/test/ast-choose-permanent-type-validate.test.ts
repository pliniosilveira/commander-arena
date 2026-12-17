// Validation of "Choose a permanent type" (Creeping Renaissance, CR 110.4, 608.2d): `chooseCreatureType` with `permanentType`, and `chosenCardType` read in the same resolution. Cards here
// are SYNTHETIC probes.
import { describe, expect, test } from 'vitest';
import { type Effect, isFeatureSupported, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const RETURN: Effect = {
  kind: 'moveToZone',
  objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you', chosenCardType: true } },
  to: 'hand',
};

const spell = (effect: Effect) =>
  singleFaceCard({
    name: 'SYNTHETIC Permanent Type Probe',
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC probe.',
    spell: { effect },
  });

describe('choose a permanent type', () => {
  test('the engine lists the feature', () => {
    expect(isFeatureSupported('selector:choosePermanentType')).toBe(true);
  });

  test('the choice and a read of it in the same resolution are valid', () => {
    expect(
      validateCard(
        spell({
          kind: 'sequence',
          effects: [{ kind: 'chooseCreatureType', permanentType: true }, RETURN],
        }),
      ),
    ).toEqual([]);
  });

  test('a read of the chosen card type without the choice is refused (CR 607.2d)', () => {
    expect(validateCard(spell(RETURN)).length).toBeGreaterThan(0);
  });

  test('permanentType is true, and goes with no other kind of choice', () => {
    for (const bad of [
      { kind: 'chooseCreatureType', permanentType: false },
      { kind: 'chooseCreatureType', permanentType: true, planeswalker: true },
      { kind: 'chooseCreatureType', permanentType: true, landType: 'nonbasic' },
      { kind: 'chooseCreatureType', permanentType: true, players: { kind: 'eachPlayer' } },
    ]) {
      expect(
        validateCard(spell(bad as unknown as Effect)).length,
        JSON.stringify(bad),
      ).toBeGreaterThan(0);
    }
  });
});
