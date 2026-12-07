// What `validateCard` allows of `exileTop.exceptBottom`: "Exile all but the bottom card of target player's library" (Nicol Bolas, the Arisen; CR 701.13, 401.1, 115.1).
// The CR text was not available here: the numbers are those the engine's comments cite.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, SUPPORTED_FEATURES, validateCard } from '../src/index';

const sorcery = (effect: Effect) =>
  singleFace({
    manaCost: ['1'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    name: 'SYNTHETIC Test Sorcery',
    types: ['sorcery'],
    spell: {
      effect,
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
    } as never,
  });

const messages = (effect: Effect) => validateCard(sorcery(effect)).map((i) => i.message);

const ALL_BUT_BOTTOM: Effect = {
  kind: 'exileTop',
  count: 1,
  from: { kind: 'target', id: 't1' },
  exceptBottom: true,
};

describe('exileTop.exceptBottom', () => {
  test('it is a supported ability feature', () => {
    expect(SUPPORTED_FEATURES.abilityFeatures).toContain('exileTopExceptBottom');
  });

  test('all but the bottom card of a target player library is valid', () => {
    expect(messages(ALL_BUT_BOTTOM)).toEqual([]);
  });

  test.each(['bottom', 'linked', 'lookAt', 'faceDown'] as const)('it is refused with %s', (key) => {
    const effect = { ...ALL_BUT_BOTTOM, [key]: true } as Effect;
    expect(messages(effect).some((m) => m.includes('all but the bottom cards'))).toBe(true);
  });

  test('the flag must be true when present', () => {
    const effect = { ...ALL_BUT_BOTTOM, exceptBottom: false } as unknown as Effect;
    expect(messages(effect).some((m) => m.includes('exceptBottom must be true'))).toBe(true);
  });
});
