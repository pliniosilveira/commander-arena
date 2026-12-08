// The trigger `transforms` and the delayed transform (CR 701.27e, 603.7c): what `validateCard` accepts. The plays through applyAction are in packages/cards/test/scenario-transform-triggers.test.ts.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, syntheticCard, validateCard } from '../src/index';

const withAbility = (ability: Ability): CardDefinition => {
  const card = syntheticCard('SYNTHETIC Plain Zombie');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] };
};
const messages = (ability: Ability) => validateCard(withAbility(ability)).map((i) => i.message);

describe('the trigger `transforms`', () => {
  test('is accepted over the permanent itself', () => {
    expect(
      messages({
        kind: 'triggered',
        trigger: { kind: 'transforms', what: { kind: 'this' } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      }),
    ).toEqual([]);
  });
});

describe('a delayed transform', () => {
  const delayed = (objects: Extract<Ability, { kind: 'triggered' }>['effect']): Ability => ({
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: { kind: 'delayedTrigger', at: { step: 'upkeep', whose: 'each' }, effect: objects },
  });

  test('of the permanent with the ability is accepted', () => {
    expect(messages(delayed({ kind: 'transform', objects: { kind: 'this' } }))).toEqual([]);
  });

  test('of an object chosen by the ability is not (CR 603.7c: nothing else is left to name)', () => {
    expect(
      messages(
        delayed({
          kind: 'transform',
          objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
        }),
      ).join('\n'),
    ).toMatch(/delayed transform/);
  });
});
