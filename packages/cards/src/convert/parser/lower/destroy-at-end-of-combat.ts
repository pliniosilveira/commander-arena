/**
 * Lowering of "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat." (Gorgon Recluse, CR 603.7, 603.7c, 701.8, 511.1): the destroy the clause
 * reads, as the engine's `delayedTrigger` at the end of combat step. Only the creature the trigger names (`triggerSources`: the other creature of the combat, or `triggerSubject`: the
 * permanent the event is about), or the creature a trigger's combat damage was dealt to (`triggerDamagedObject`, Ohran Viper: "Whenever ~ deals combat damage to a creature"), which
 * the engine binds as the ability is created; any other object is refused, never guessed. "When ~ blocks, return it to its owner's hand at end of combat." (Wall of Junk) is the same
 * for a return to the hand of the permanent the trigger is about (CR 400.7: the engine binds the permanent, so one that left the battlefield and came back is a new object and is not returned).
 */
import type { IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { lowerClause } from './effects';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerContext, LowerFailure, LowerResult } from './types';

/** The plain instruction each "... at end of combat" verb of `effect.self-at-end-of-combat` is, and what the engine runs for it. */
const SELF_VERBS: Readonly<
  Record<string, { readonly verb: string; readonly kind: string; readonly feature: FeatureRef }>
> = {
  sacrificeAtEndOfCombat: { verb: 'sacrifice', kind: 'sacrifice', feature: 'effect:sacrifice' },
  removeCountersSelfAtEndOfCombat: {
    verb: 'removeCountersSelf',
    kind: 'removeCounters',
    feature: 'effect:removeCounters',
  },
  addCountersAtEndOfCombat: {
    verb: 'addCounters',
    kind: 'addCounters',
    feature: 'effect:addCounters',
  },
};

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
  const returns = clause.verb === 'returnAtEndOfCombat';
  // "sacrifice it at end of combat", "remove a +1/+1 counter from it ...", "put a -1/-1 counter on it ..." (Mardu Blazebringer, Clockwork Beetle, Wicker Warcrawler): the permanent with the
  // ability, which the engine binds as the delayed ability is made, like the return of Wall of Junk.
  const own = SELF_VERBS[clause.verb];
  const blocked = missingFeatures(
    own !== undefined
      ? ['effect:delayedTrigger', own.feature]
      : returns
        ? ['effect:delayedTrigger', 'effect:moveToZone']
        : ['effect:delayedTrigger', 'effect:destroy', 'ability:delayedDestroy'],
  );
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const lowered = lowerClause(
    { ...clause, verb: own !== undefined ? own.verb : returns ? 'return' : 'destroy' },
    ctx,
  );
  if (!lowered.ok) return lowered;
  const [only, ...rest] = lowered.value;
  if (only === undefined || rest.length > 0) return refuse(sentence);
  if (own !== undefined) {
    const named = only.kind === own.kind && 'objects' in only ? only.objects.kind : undefined;
    if (named !== 'this') return refuse(sentence);
    return {
      ok: true,
      value: [{ kind: 'delayedTrigger', at: { step: 'combatEnd', whose: 'each' }, effect: only }],
      rule: clause.rule,
    };
  }
  const named =
    (returns && only.kind === 'moveToZone' && only.to === 'hand') ||
    (!returns && only.kind === 'destroy')
      ? only.objects.kind
      : undefined;
  // Wall of Junk: "it" of "When ~ blocks" is the permanent with the ability (`this`), which the engine binds as the delayed ability is made (Sakashima the Impostor's return); a
  // delayed return of any other object is not read.
  // Wall of Tears: "that creature" of "When ~ blocks a creature" is the other creature of the combat (`triggerSources`), bound the same way (CR 400.7).
  const bound = returns
    ? named === 'this' || named === 'triggerSources' || named === 'triggerSubject'
    : named === 'triggerSources' || named === 'triggerSubject' || named === 'triggerDamagedObject';
  if (!bound) {
    return refuse(sentence);
  }
  return {
    ok: true,
    value: [{ kind: 'delayedTrigger', at: { step: 'combatEnd', whose: 'each' }, effect: only }],
    rule: clause.rule,
  };
}
