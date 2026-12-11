// Obscura Operation deck, group 3: what `validateCard` says about the new reads of the group. A spell's `castCard` of the card a trigger is about (`triggerSubject`, CR 701.9a) and the
// mana value limit "equal or lesser" of the permanent a spell just returned (`manaValueOf` of `moved`, CR 202.3). The cards are the SYNTHETIC "Echo Rite" with its effect replaced.
import { expect, test } from 'vitest';
import { type CardDefinition, type Effect, syntheticCard, validateCard } from '../src/index';

function withEffect(effect: Effect): CardDefinition {
  const base = syntheticCard('SYNTHETIC Echo Rite');
  const [face, ...rest] = base.faces;
  if (face === undefined) throw new Error('no face');
  return { ...base, faces: [{ ...face, spell: { effect } }, ...rest] };
}

const LIMIT = { kind: 'manaValueOf', of: { kind: 'moved' } } as const;

test('a spell that limits a target by the mana value of what it moved, outside a reflexive ability that carries it, is refused', () => {
  const effect = {
    kind: 'moveToZone',
    objects: {
      kind: 'target',
      id: 't1',
      filter: { zone: 'graveyard', manaValueAtMost: LIMIT },
    },
    to: 'battlefield',
  } as unknown as Effect;
  expect(validateCard(withEffect(effect)).length).toBeGreaterThan(0);
});

test('a spell that casts the card a trigger is about is refused: a spell has no trigger event', () => {
  const effect: Effect = { kind: 'castCard', object: { kind: 'triggerSubject' } };
  expect(validateCard(withEffect(effect)).length).toBeGreaterThan(0);
});
