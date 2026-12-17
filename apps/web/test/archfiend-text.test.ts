// The words the board shows for "Whenever a source an opponent controls deals damage to ~, that source's controller loses that much life unless they sacrifice that many permanents of
// their choice" (Archfiend of Spite; CR 120.3, 118.12a, 701.21a, 608.2c): the trigger, the cost and the gist of the ability, built by hand so a wording that drifts from the AST fails here.
import type { StackAbility } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { unlessCostPhrase } from '../src/game/cost-text';
import { triggerWording } from '../src/game/trigger-text';
import { triggerGist } from '../src/ui/decisions/ability-label';

const ability: StackAbility = {
  kind: 'triggered',
  trigger: { kind: 'dealtDamage', what: { kind: 'this' }, sourceController: 'opponent' },
  effect: {
    kind: 'unlessPays',
    player: { kind: 'triggerPlayer' },
    cost: [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
    effect: {
      kind: 'loseLife',
      player: { kind: 'triggerPlayer' },
      amount: { kind: 'triggerDamage' },
    },
  },
};

describe('Archfiend of Spite words', () => {
  const ctx = { self: 'this creature' };

  test('the trigger names the source an opponent controls', () => {
    expect(triggerWording(ability.trigger, ctx)).toBe(
      'Whenever a source an opponent controls deals damage to this creature',
    );
    expect(
      triggerWording({ ...ability.trigger, combat: true } as typeof ability.trigger, ctx),
    ).toBe('Whenever a source an opponent controls deals combat damage to this creature');
  });

  test('the payment is that many permanents, not one', () => {
    expect(
      unlessCostPhrase(
        [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
        true,
      ),
    ).toBe('sacrifices that many permanents');
  });

  test('the ability on the stack says what is lost and what stops it', () => {
    expect(triggerGist(ability, undefined)).toMatch(
      /loses that much life unless .* sacrifices? that many permanents/i,
    );
  });
});
