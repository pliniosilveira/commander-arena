/**
 * Lowering of "If its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to ..." (The First Tyrannic War; CR 107.3, 614.1c, 122.6): the sentence is not an
 * instruction of its own. It completes the `moveToZone` onto the battlefield right before it with the engine's `withCountersAmount` of `ifXInManaCost`, and is refused anywhere else.
 */
import type { IrSentence } from '../ir/types';
import { amountArg, type Effects } from './clauses';
import { missingFeatures } from './features';
import type { LowerContext, LowerFailure, LowerResult } from './types';

interface Step {
  readonly effects: Effects;
}

/** The effect `lowerEntersWithCountersIfX` makes of the sentence, or null when the sentence is no such rider. */
export function lowerEntersWithCountersIfX(
  sentence: IrSentence,
  previous: Step | undefined,
  ctx: LowerContext,
  refuse: (sentence: IrSentence) => LowerFailure,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'entersWithCountersAmountIfX') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  const counter = clause.args.counter;
  const [effect, ...rest] = previous?.effects ?? [];
  if (counter?.kind !== 'name') return refuse(sentence);
  // One permanent chosen or targeted by the move before it, with no counters of its own yet ("it" is that one permanent).
  if (
    effect?.kind !== 'moveToZone' ||
    rest.length > 0 ||
    effect.to !== 'battlefield' ||
    effect.withCounters !== undefined ||
    effect.withCountersAmount !== undefined ||
    (effect.objects.kind !== 'choose' && effect.objects.kind !== 'target') ||
    (effect.objects.kind === 'choose' && (effect.objects.count ?? 1) !== 1)
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'ability:moveWithCountersAmount',
    'ability:moveWithCountersIfX',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const amount = amountArg(clause, 'amount', ctx);
  if (!amount.ok) return amount;
  return {
    ok: true,
    value: [
      {
        ...effect,
        withCountersAmount: {
          counter: counter.name,
          amount: amount.value,
          ifXInManaCost: true,
        },
      },
    ],
    rule: clause.rule,
  };
}
