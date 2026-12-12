// validateCard for the condition `blockingOrBlockedBy` ("as long as it's blocking or blocked by a Goblin or Orc", Sting, the Glinting Dagger; CR 506.4, 509.1g, 613.8): a static
// ability may read it because the combat in progress is no characteristic; the other creature is read through layers 1, 4 and 5 only. The SYNTHETIC card is defined here.
import { describe, expect, test } from 'vitest';
import type { Ability, Condition } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

const withCondition = (condition: Condition): CardDefinition =>
  singleFace({
    name: 'SYNTHETIC Test Equipment',
    manaCost: ['2'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'attached' },
          keyword: { kind: 'firstStrike' },
        },
        condition,
      } as Ability,
    ],
  });

const messages = (c: Condition) => validateCard(withCondition(c)).map((i) => i.message);

describe('the condition blockingOrBlockedBy in a static ability', () => {
  test('a creature type, or two, of the creature it is attached to or of the permanent itself', () => {
    expect(
      messages({
        kind: 'blockingOrBlockedBy',
        of: { kind: 'attached' },
        filter: { anyOf: [{ subtypes: ['Goblin'] }, { subtypes: ['Orc'] }] },
      }),
    ).toEqual([]);
    expect(
      messages({
        kind: 'blockingOrBlockedBy',
        of: { kind: 'this' },
        filter: { subtypes: ['Goblin'] },
      }),
    ).toEqual([]);
  });

  test('a filter that reads a keyword or the power of the other creature is refused (CR 613.8)', () => {
    expect(
      messages({
        kind: 'blockingOrBlockedBy',
        of: { kind: 'attached' },
        filter: { keywords: ['flying'] },
      }).join('\n'),
    ).toContain('cannot read a keyword');
  });

  test('another object than this permanent or the one it is attached to is refused', () => {
    expect(
      messages({
        kind: 'blockingOrBlockedBy',
        of: { kind: 'target', index: 0 },
        filter: { subtypes: ['Goblin'] },
      } as unknown as Condition).join('\n'),
    ).toContain('blockingOrBlockedBy reads this permanent or the one it is attached to');
  });
});
