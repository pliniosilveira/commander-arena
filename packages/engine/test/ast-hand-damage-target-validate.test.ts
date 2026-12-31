// "~ deals damage to target player equal to the number of cards in that player's hand" (Runeflare Trap; CR 402.1, 115.1): the hand-size amount of a dealDamage is read for each player the
// damage is dealt to, so a `target` selector may carry it only when its slot is a player, never an object or "any target".
import { describe, expect, test } from 'vitest';
import { type Ability, type TargetSpec, validateAbility } from '../src/index';

const ability = (what: TargetSpec['what']): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  targets: [{ id: 't1', what }],
  effect: {
    kind: 'dealDamage',
    amount: { kind: 'cardsInHandOfAffected' },
    to: { kind: 'target', id: 't1' },
  },
});

describe('cardsInHandOfAffected on a target selector', () => {
  test('a player target is valid', () => {
    expect(validateAbility(ability({ kind: 'player', filter: 'any' }))).toEqual([]);
  });

  test('any target is refused, since it can be an object', () => {
    expect(validateAbility(ability({ kind: 'anyTarget' })).map((i) => i.path)).toContain(
      'ability.effect.amount',
    );
  });

  test('a creature target is refused', () => {
    expect(validateAbility(ability({ kind: 'creature' } as never)).map((i) => i.path)).toContain(
      'ability.effect.amount',
    );
  });
});
