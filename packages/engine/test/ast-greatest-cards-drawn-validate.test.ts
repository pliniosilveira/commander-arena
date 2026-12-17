// `greatestCardsDrawnByAnOpponent` (Thought Sponge, CR 121.1, 614.12) is checked by `validateCard`: it is a count of an `entersWithCounters` replacement and an amount of an
// effect, and a static ability's power and toughness do not read it. The cards are SYNTHETIC shapes built from a fixture, not real cards.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';

const base = syntheticCard('SYNTHETIC Cursed Looking Glass');
const face = base.faces[0];
if (face === undefined) throw new Error('no face');
const withAbilities = (abilities: unknown[]) =>
  ({ ...base, faces: [{ ...face, abilities }] }) as never;

const greatest = { kind: 'greatestCardsDrawnByAnOpponent' };

describe('greatestCardsDrawnByAnOpponent (CR 121.1, 614.12)', () => {
  test('is valid as the count of an enters-with-counters replacement', () => {
    expect(
      validateCard(
        withAbilities([
          {
            kind: 'replacement',
            replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: greatest },
          },
        ]),
      ),
    ).toEqual([]);
  });

  test('is valid as the amount of an effect', () => {
    expect(
      validateCard(
        withAbilities([
          {
            kind: 'triggered',
            trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
            effect: { kind: 'draw', player: { kind: 'you' }, count: greatest },
          },
        ]),
      ),
    ).toEqual([]);
  });

  test('an unknown kind next to it is refused', () => {
    expect(
      validateCard(
        withAbilities([
          {
            kind: 'replacement',
            replacement: {
              kind: 'entersWithCounters',
              counter: '+1/+1',
              count: { kind: 'greatestCardsDrawnByAnOpponents' },
            },
          },
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });
});
