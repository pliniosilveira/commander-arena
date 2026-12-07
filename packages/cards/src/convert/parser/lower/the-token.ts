/**
 * Lowering of "At the beginning of your next end step, sacrifice it unless you pay {W}{U}{B}{R}{G}." (Ashling, the Limitless; CR 118.12a, 701.21a, 603.7c): the instruction of the delayed
 * sentence, about the tokens the instruction before it made (`ctx.tokensMade`, the engine's `moved`); after anything else it is not lowered (never guessed). Satya, Aetherflux Genius
 * (CR 107.14, 608.2c): "sacrifice that token unless you pay an amount of {E} equal to its mana value", the energy worked out from the token as the delayed ability resolves.
 */
import type { Cost, ObjectRef } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import type { Lowering } from './types';

const SACRIFICE_MADE_UNLESS_PAYS: Lowering<IrClause, Effects> = {
  head: 'sacrificeMadeUnlessPays',
  id: 'lower.sacrifice-made-unless-pays',
  needs: ['effect:unlessPays', 'effect:sacrifice', 'selector:moved', 'cost:mana'],
  lower(clause, ctx) {
    // Gateway Plaza (CR 118.12a, 701.21a, 603.2): "When ~ enters, sacrifice it unless you pay {1}": with no instruction before it and every event of the trigger about the
    // permanent itself, "it" is that permanent (the engine's `objects: self`), sacrificed by its controller; never "that token", never after an earlier instruction.
    const selfObjects: ObjectRef | null =
      !ctx.tokensMade &&
      ctx.itIsSelf &&
      ctx.owner === 'ability' &&
      !ctx.selfGone &&
      ctx.lowered === 0 &&
      clause.args.viaIt?.kind === 'flag' &&
      clause.args.energyOfManaValue === undefined
        ? { kind: 'this' }
        : null;
    if (!ctx.tokensMade && selfObjects === null) return failure(clause);
    const lowered: Cost[] = [];
    if (clause.args.energyOfManaValue?.kind === 'flag') {
      // "Its mana value": the token's, read from `moved` as the delayed ability resolves (the engine carries the tokens to it).
      lowered.push({
        kind: 'energyAmount',
        amount: { kind: 'manaValueOf', of: { kind: 'moved' } },
      });
    } else {
      const costs = arg(clause, 'cost');
      if (costs?.kind !== 'costList') return failure(clause);
      for (const c of costs.costs) {
        const one = lowerCost(c, { unless: true });
        if (!one.ok) return one;
        lowered.push(one.value);
      }
    }
    return {
      ok: true,
      value: [
        {
          kind: 'unlessPays',
          player: { kind: 'you' },
          cost: lowered,
          effect: { kind: 'sacrifice', objects: selfObjects ?? { kind: 'moved' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const THE_TOKEN_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SACRIFICE_MADE_UNLESS_PAYS,
];
