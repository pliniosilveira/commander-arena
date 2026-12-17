/**
 * Lowering of "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat." (Gorgon Recluse, CR 603.7, 603.7c, 701.8, 511.1): the destroy the clause
 * reads, as the engine's `delayedTrigger` at the end of combat step. Only the creature the trigger names (`triggerSources`: the other creature of the combat, or `triggerSubject`: the
 * permanent the event is about), or the creature a trigger's combat damage was dealt to (`triggerDamagedObject`, Ohran Viper: "Whenever ~ deals combat damage to a creature"), which
 * the engine binds as the ability is created; any other object is refused, never guessed.
 */
import type { IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { lowerClause } from './effects';
import { missingFeatures } from './features';
import type { LowerContext, LowerFailure, LowerResult } from './types';

function refuse(sentence: IrSentence): LowerFailure {
  return {
    ok: false,
    needs: [],
    at: sentence.span,
    rule: sentence.clauses[0]?.rule ?? sentence.rule,
  };
}

export function lowerDestroyAtEndOfCombat(
  sentence: IrSentence,
  ctx: LowerContext,
): LowerResult<Effects> {
  const [clause, ...more] = sentence.clauses;
  if (
    clause === undefined ||
    more.length > 0 ||
    clause.optional ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined
  ) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:delayedTrigger',
    'effect:destroy',
    'ability:delayedDestroy',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const lowered = lowerClause({ ...clause, verb: 'destroy' }, ctx);
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (
    only?.kind !== 'destroy' ||
    rest.length > 0 ||
    (only.objects.kind !== 'triggerSources' &&
      only.objects.kind !== 'triggerSubject' &&
      only.objects.kind !== 'triggerDamagedObject')
  ) {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: [{ kind: 'delayedTrigger', at: { step: 'combatEnd', whose: 'each' }, effect: only }],
    rule: clause.rule,
  };
}
