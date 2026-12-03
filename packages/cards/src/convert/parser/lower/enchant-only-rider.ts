/**
 * Lowering of "Only creatures can be enchanted this way." (Virtue and Valor deck, issue 139, Retether; CR 303.4f, 303.4g): the sentence is not an instruction of its own, it completes the
 * return to the battlefield right before it (`moveToZone.hostTypes`) and is refused anywhere else.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

interface Step {
  readonly effects: Effects;
}

/** The effect `lowerEnchantOnlyRider` makes of the rider in `sentence`, or null when the sentence is no such rider. */
export function lowerEnchantOnlyRider(
  sentence: IrSentence,
  previous: Step | undefined,
  refuse: (sentence: IrSentence) => LowerFailure,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'onlyCreaturesEnchanted') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  const [effect, ...rest] = previous?.effects ?? [];
  // Only the plain return: no host named, no restriction yet, and no choice among cards (that choice asks its own question).
  if (
    effect?.kind !== 'moveToZone' ||
    rest.length > 0 ||
    effect.to !== 'battlefield' ||
    effect.attachTo !== undefined ||
    effect.hostTypes !== undefined ||
    effect.objects.kind === 'choose'
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures(['ability:moveHostTypes']);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const done: Effect = { ...effect, hostTypes: ['creature'] };
  return { ok: true, value: [done], rule: clause.rule };
}
