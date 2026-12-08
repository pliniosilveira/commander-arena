// Validation of `lookAtTop` with `take.totalManaValueAtMost` (Smelting Vat, CR 202.3, 608.2h, 113.7a): the cards taken have a total mana value no more than an amount read as the effect
// runs, here the mana value of the permanent sacrificed to pay the cost. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const reveal = (take: object): Effect =>
  ({
    kind: 'lookAtTop',
    count: 8,
    revealAll: true,
    take: {
      filter: { types: ['artifact'], notTypes: ['creature'] },
      max: 2,
      to: 'battlefield',
      totalManaValueAtMost: { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } },
      ...take,
    },
    rest: 'bottomRandom',
  }) as Effect;

const vat = (effect: Effect, sacrifices = true) =>
  singleFace({
    name: 'SYNTHETIC Test Vat',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [
      {
        kind: 'activated',
        cost: sacrifices ? [{ kind: 'sacrifice', what: { types: ['artifact'] } }] : [],
        effect,
      },
    ],
  });
const messages = (effect: Effect, sacrifices = true) =>
  validateCard(vat(effect, sacrifices)).map((i) => i.message);

describe('lookAtTop with take.totalManaValueAtMost', () => {
  test('is accepted onto the battlefield, reading the mana value of the permanent sacrificed to pay the cost', () => {
    expect(messages(reveal({}))).toEqual([]);
  });

  test('is refused for the hand, or with a fixed total as well', () => {
    expect(messages(reveal({ to: 'hand' })).join('\n')).toMatch(/totalManaValueAtMost/);
    expect(messages(reveal({ totalManaValue: 4 })).join('\n')).toMatch(/totalManaValueAtMost/);
  });

  test('the sacrificed permanent is read only where a cost sacrificed one', () => {
    expect(messages(reveal({}), false)).not.toEqual([]);
  });
});
