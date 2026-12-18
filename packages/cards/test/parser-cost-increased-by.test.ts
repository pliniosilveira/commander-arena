// `restriction.cost-increased-by` (Loreseeker's Stone, CR 601.2f, 602.2b): "This ability costs {1} more to activate for each card in your hand."
// lowers to the engine's `costIncreasedBy` of the activated ability (run in packages/engine/test/scenario-xx-cost-increased-by.test.ts).
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('"This ability costs {1} more to activate for each ..."', () => {
  test("Loreseeker's Stone: a count of the cards in your hand", () => {
    const abilities = readAll(
      '{3}, {T}: Draw three cards. This ability costs {1} more to activate for each card in your hand.',
      'artifact',
    ).abilities;
    expect(abilities).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['3'] }, { kind: 'tap' }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: 3 },
        costIncreasedBy: {
          amount: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
        },
      },
    ]);
  });

  test('"{2} more for each artifact you control": a multiple of a count', () => {
    const [ability] = readAll(
      '{4}: Draw a card. This ability costs {2} more to activate for each artifact you control.',
      'artifact',
    ).abilities;
    expect(ability?.kind === 'activated' ? ability.costIncreasedBy : undefined).toEqual({
      amount: {
        kind: 'multiple',
        factor: 2,
        of: { kind: 'countOf', filter: { types: ['artifact'], controller: 'you' } },
      },
    });
  });
});
