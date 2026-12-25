/** Lowerings of `rules/effect/open-hostility-a.ts`. */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

/** "Creatures your opponents control block this turn if able, and you choose how those creatures block" (CR 509.1a, 509.1c, 611.2c): `restrictGroup` of `mustBlock` and `controlBlocks` of theirs. */
const OPPONENTS_BLOCK_YOU_CHOOSE: Lowering<IrClause, Effects> = {
  head: 'opponentsBlockYouChoose',
  id: 'lower.opponents-block-you-choose',
  needs: ['effect:restrictGroup', 'effect:controlBlocks'],
  lower(clause) {
    const effects: Effect[] = [
      {
        kind: 'restrictGroup',
        creatures: { types: ['creature'], controller: 'opponent' },
        restriction: 'mustBlock',
        duration: 'untilEndOfTurn',
      },
      { kind: 'controlBlocks', defenders: 'opponents' },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Sacrifice it and attach ~ to a creature you control. If you do, untap all creatures you control and after this phase, there is an additional combat phase." (CR 701.3, 701.21a, 500.8).
 * Only the ability of "enchanted creature deals combat damage to a player", where "it" is that creature. The host is chosen as the ability resolves (not targeted), among what the Aura could
 * enchant; "If you do" asks for both: something was sacrificed and the Aura is now attached to a creature (with nothing to move to it goes to the graveyard as a state-based action).
 */
const SACRIFICE_IT_AND_REATTACH: Lowering<IrClause, Effects> = {
  head: 'sacrificeItAndReattach',
  id: 'lower.sacrifice-it-and-reattach',
  needs: [
    'effect:sacrifice',
    'effect:chooseObjects',
    'selector:chosen',
    'effect:attach',
    'effect:conditional',
    'effect:untap',
    'effect:extraCombat',
  ],
  lower(clause, ctx) {
    if (!/^(?:whenever|when) enchanted creature deals combat damage to a player,/iu.test(ctx.text))
      return failure(clause);
    const effects: Effect[] = [
      { kind: 'sacrifice', objects: { kind: 'triggerSubject' } },
      {
        kind: 'chooseObjects',
        id: 'host',
        filter: { types: ['creature'], controller: 'you' },
        count: 1,
        exactly: true,
        hostsSource: true,
      },
      { kind: 'attach', object: { kind: 'this' }, to: { kind: 'chosen', id: 'host' } },
      {
        kind: 'conditional',
        condition: {
          kind: 'and',
          terms: [
            { kind: 'thisWayAtLeast', what: 'sacrificed', count: 1 },
            {
              kind: 'thisMatches',
              filter: { attachedTo: { kind: 'matching', filter: { types: ['creature'] } } },
            },
          ],
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'untap',
              objects: { kind: 'each', filter: { types: ['creature'], controller: 'you' } },
            },
            { kind: 'extraCombat' },
          ],
        },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const OPEN_HOSTILITY_A_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OPPONENTS_BLOCK_YOU_CHOOSE,
  SACRIFICE_IT_AND_REATTACH,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const OPEN_HOSTILITY_A_NEEDS: readonly FeatureRef[] = [
  'effect:restrictGroup',
  'effect:controlBlocks',
  'effect:sacrifice',
  'effect:chooseObjects',
  'selector:chosen',
  'effect:attach',
  'effect:conditional',
  'effect:untap',
  'effect:extraCombat',
];
