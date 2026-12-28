// validateCard for `exileUntilFound` with `shuffleRest` ("... until they exile an instant or sorcery card, then shuffles the rest into their library", CR 701.13, 701.24): it goes with
// nothing else that says where the cards go.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const messages = (over: object) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Test Sorcery',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      spell: {
        effect: {
          kind: 'exileUntilFound',
          players: { kind: 'eachOpponent' },
          filter: { types: ['instant'] },
          shuffleRest: true,
          ...over,
        } as never as Effect,
      },
    }),
  ).map((i) => i.message);

describe('exileUntilFound shuffleRest', () => {
  test('is accepted on its own', () => {
    expect(messages({})).toEqual([]);
  });

  test.each([
    { shuffleRest: false },
    { restToBottom: true },
    { onlyFound: true },
    { totalManaValue: 3, filter: {} },
    { players: { kind: 'you' }, outcome: { found: 'battlefield', rest: 'bottomRandom' } },
  ])('is refused with %o', (over) => {
    expect(messages(over).join()).toContain('shuffleRest');
  });
});
