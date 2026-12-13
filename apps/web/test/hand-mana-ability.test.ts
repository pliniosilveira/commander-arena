/** A mana ability that works from the hand (CR 113.6b, "Exile this card from your hand: Add {R}."): the model tells it from an ordinary hand card. */
import type { ObjectId, ObjectView, PriorityDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { hasHandManaAbility } from '../src/ui/decisions/abilities';
import { lookupIndexFor } from './decisions-helpers';

const id = 'o1' as ObjectId;
const card = (zone: string) => ({ id, zone }) as unknown as ObjectView;
const decision = (source: ObjectId): PriorityDecision =>
  ({
    kind: 'priority',
    options: [{ kind: 'activateAbility', source, ability: 0 }],
  }) as unknown as PriorityDecision;

describe('hasHandManaAbility', () => {
  test('true for a card in the hand with an ability option', () => {
    expect(hasHandManaAbility(decision(id), id, lookupIndexFor([card('hand')]))).toBe(true);
  });
  test('false on the battlefield, for another source, or without an index', () => {
    expect(hasHandManaAbility(decision(id), id, lookupIndexFor([card('battlefield')]))).toBe(false);
    expect(hasHandManaAbility(decision('o2' as ObjectId), id, lookupIndexFor([card('hand')]))).toBe(
      false,
    );
    expect(hasHandManaAbility(decision(id), id)).toBe(false);
  });
});
