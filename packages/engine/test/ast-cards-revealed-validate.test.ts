// Audacious Reshapers (Lorehold Legacies deck): what `validateCard` allows of "damage equal to the number of cards revealed this way" (the `thisWay` count `cardsRevealed` of a
// `revealUntil`, CR 701.20a, 608.2c). SYNTHETIC cards only. CR text unverified (absent).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, validateCard } from '../src/index';

const messages = (effect: Effect) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Sorcery',
      manaCost: ['1'],
      colors: [],
      colorIdentity: [],
      oracleText: 'Test.',
      types: ['sorcery'],
      spell: { effect },
    }),
  ).map((i) => i.message);

const REVEAL: Effect = { kind: 'revealUntil', filter: { types: ['artifact'] }, put: 'battlefield' };
const HURT: Effect = {
  kind: 'dealDamage',
  to: { kind: 'you' },
  amount: { kind: 'thisWay', what: 'cardsRevealed' },
};

describe('thisWay cardsRevealed', () => {
  test('is read after a revealUntil of the same sequence', () => {
    expect(messages({ kind: 'sequence', effects: [REVEAL, HURT] })).toEqual([]);
  });

  test('is refused with no revealUntil before it', () => {
    expect(messages({ kind: 'sequence', effects: [HURT] }).length).toBeGreaterThan(0);
    expect(messages({ kind: 'sequence', effects: [HURT, REVEAL] }).length).toBeGreaterThan(0);
  });
});
