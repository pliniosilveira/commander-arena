// The static `modifyPt` amount `controllerLifeLostThisTurn` (Greven, Predator Captain; CR 119.3, 613.4c, 604.3): the controller's own life lost this turn, read as the layers are worked
// out. Valid in a plain +N/+N; a characteristic-defining ability counts objects, not life, so it is refused there. The cards are inline and SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const card = (name: string, staticAbility: unknown) =>
  singleFace({
    name: `SYNTHETIC ${name}`,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC: power follows the life lost.',
    abilities: [{ kind: 'static', static: staticAbility as never }],
  });

describe('controllerLifeLostThisTurn as a static power amount', () => {
  test('a plain +X/+0 of the permanent itself is valid', () => {
    expect(
      validateCard(
        card('Life Lost Bonus', {
          kind: 'modifyPt',
          subject: { kind: 'this' },
          power: { kind: 'controllerLifeLostThisTurn' },
          toughness: 0,
        }),
      ),
    ).toEqual([]);
  });

  test('a characteristic-defining ability cannot count life lost', () => {
    expect(
      validateCard(
        card('Life Lost Defined', {
          kind: 'characteristicPt',
          power: { kind: 'controllerLifeLostThisTurn' },
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
