// Validation of the effect `exileInsteadOfGraveyardThisTurn` ("If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead", CR 614.1a, 611.2a):
// a filter of the permanents with no zone, and `returnAtNextEndStep` only as true. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { type Effect, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

function spell(effect: Effect) {
  return singleFaceCard({
    name: 'SYNTHETIC Exile Instead Probe',
    manaCost: ['1'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: { targets: [], effect },
  });
}

const messages = (effect: Effect) => validateCard(spell(effect)).map((i) => i.message);

describe('exileInsteadOfGraveyardThisTurn (CR 614.1a)', () => {
  test('a filter of the permanents, with or without the return, is well formed', () => {
    expect(
      messages({ kind: 'exileInsteadOfGraveyardThisTurn', what: { controller: 'you' } }),
    ).toEqual([]);
    expect(
      messages({
        kind: 'exileInsteadOfGraveyardThisTurn',
        what: { controller: 'you', types: ['creature'] },
        returnAtNextEndStep: true,
      }),
    ).toEqual([]);
  });

  test('the filter names no zone: the permanents are read on the battlefield', () => {
    const found = messages({
      kind: 'exileInsteadOfGraveyardThisTurn',
      what: { controller: 'you', zone: 'graveyard' },
    });
    expect(found.some((m) => m.includes('names no zone'))).toBe(true);
  });
});
