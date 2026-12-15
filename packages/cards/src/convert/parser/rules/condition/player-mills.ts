/**
 * Condition rule of the Sneak Attack deck (Anowon, the Ruin Thief): "the player mills at least one creature card this way" (CR 608.2c, 701.17a, 400.7j).
 */
import { pattern, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { WHAT_IT_IS } from './recursion';

/**
 * `condition.that-player-mills-this-way`: "the player mills at least one creature card this way", "that player mills at least one land card this way" (CR 608.2c, 701.17a, 400.7j: the
 * cards the mill before it put into the graveyard are what the condition asks about; with nothing milled it is false). The player is the one the trigger is about, who milled
 * in the clause before. The engine's `objectMatches` of the objects that were moved, with `any`, as `condition.milled-this-way` reads a mill of your own library; the lowering refuses
 * it when the clause before is not a mill by that player. Not read: "at least two", no "at least one", a missing "this way", another verb.
 */
export const CONDITION_THAT_PLAYER_MILLS_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.that-player-mills-this-way',
  family: 'condition',
  leading: ['the', 'that'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 701.17a (Mill)', 'CR 400.7j (General)'],
  examples: [
    'the player mills at least one creature card this way',
    'that player mills at least one land card this way',
    'the player mills at least one Zombie card this way',
  ],
  rejects: [
    'the player mills at least one creature card',
    'the player mills at least two creature cards this way',
    'the player mills a creature card this way',
    'the player mills at least one creature card this way.',
    'the player mills at least one creature card this way and',
    'the player discards at least one creature card this way',
    'an opponent mills at least one creature card this way',
    'the player mills at least one Banana card this way',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/(?:the|that) player mills at least one /iu),
        WHAT_IT_IS,
        pattern(/ this way(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'milledThisWay', filter: r.value.value[1], byTriggerPlayer: true },
        span: { start: pos, end: r.pos },
        rule: 'condition.that-player-mills-this-way',
      },
      pos: r.pos,
    };
  },
});

export const PLAYER_MILLS_CONDITION_RULES = [CONDITION_THAT_PLAYER_MILLS_THIS_WAY];
