// Validation of the condition "movedShareColorNonland" (Sphinx's Tutelage; CR 105.1, 608.2c): where it is accepted (the test of a `repeatWhile` ending in a mill, or a `conditional`
// after a mill) and where it is refused with a message, never half run.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

function withAbility(name: string, ability: unknown): CardDefinition {
  const card = syntheticCard(name);
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
}
const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);
const NAME = 'SYNTHETIC Rivendell Warden';
const triggered = (effect: unknown, targets?: unknown) => ({
  kind: 'triggered',
  trigger: { kind: 'drawn', who: 'you' },
  ...(targets === undefined ? {} : { targets }),
  effect,
});
const MILL = { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 2 };
const TARGET = [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }];
const SHARE = { kind: 'movedShareColorNonland' };

describe('movedShareColorNonland', () => {
  test('the test of a repeated mill of a target opponent is valid', () => {
    const card = withAbility(
      NAME,
      triggered({ kind: 'repeatWhile', effects: [MILL], condition: SHARE }, TARGET),
    );
    expect(messages(card)).toEqual([]);
  });
  test('after a mill, a conditional may read it', () => {
    const card = withAbility(
      NAME,
      triggered(
        {
          kind: 'sequence',
          effects: [
            MILL,
            {
              kind: 'conditional',
              condition: SHARE,
              effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
            },
          ],
        },
        TARGET,
      ),
    );
    expect(messages(card)).toEqual([]);
  });
  test('with no instruction before it that moved cards it is refused', () => {
    const card = withAbility(
      NAME,
      triggered({
        kind: 'conditional',
        condition: SHARE,
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      }),
    );
    expect(messages(card).length).toBeGreaterThan(0);
  });
  test('as the intervening if of a trigger it is refused', () => {
    const card = withAbility(NAME, {
      ...triggered({ kind: 'gainLife', player: { kind: 'you' }, amount: 1 }),
      interveningIf: SHARE,
    });
    expect(messages(card).join(' | ')).toContain('only valid in a conditional effect');
  });
  test('a repeated process that ends with no mill is still refused', () => {
    const card = withAbility(
      NAME,
      triggered({
        kind: 'repeatWhile',
        effects: [{ kind: 'draw', player: { kind: 'you' }, count: 1 }],
        condition: SHARE,
      }),
    );
    expect(messages(card).join(' | ')).toContain('ends with a mill');
  });
});
