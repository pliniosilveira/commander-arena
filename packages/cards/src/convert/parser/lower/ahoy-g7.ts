/**
 * Lowerings of group 7 of the Ahoy Mateys deck (control and "until" effects): "That creature doesn't untap during its controller's untap step for as long as you control ~."
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "That creature doesn't untap during its controller's untap step for as long as you control ~." (CR 502.3, 611.2b, 611.2c): the engine's `restrict` of `doesntUntap` with the duration
 * `forAsLongAsYouControlThis`, for the object an earlier instruction named (or a target); an ability of a permanent only (the engine refuses it elsewhere).
 */
function doesntUntapWhile(
  head: string,
  id: string,
  duration: 'forAsLongAsYouControlThis' | 'forAsLongAsThisRemains' | 'forAsLongAsThisRemainsTapped',
): Lowering<IrClause, Effects> {
  const needs = ['effect:restrict', `duration:${duration}`] as const;
  return {
    head,
    id,
    needs: [...needs],
    lower(clause, ctx) {
      const objects = arg(clause, 'objects');
      if (objects?.kind !== 'noun') return failure(clause);
      const blocked = missingFeatures([...needs]);
      if (blocked.length > 0)
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      const selector = objectSelectorOf(objects, ctx, { eachMention: true, triggerSubject: true });
      if (!selector.ok) return selector;
      const effect: Effect = {
        kind: 'restrict',
        objects: selector.value,
        restriction: 'doesntUntap',
        duration,
      };
      return { ok: true, value: [effect], rule: clause.rule };
    },
  };
}

export const AHOY_G7_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  doesntUntapWhile(
    'doesntUntapWhileControlling',
    'lower.doesnt-untap-while-controlling',
    'forAsLongAsYouControlThis',
  ),
  // CR 611.2b (Origin of Iron Man, Somnophore): "for as long as this Saga remains on the battlefield".
  doesntUntapWhile(
    'doesntUntapWhileRemainsOnBattlefield',
    'lower.doesnt-untap-while-remains',
    'forAsLongAsThisRemains',
  ),
  // CR 611.2b (Sand Squid, Amber Prison): "for as long as this creature remains tapped".
  doesntUntapWhile(
    'doesntUntapWhileRemainsTapped',
    'lower.doesnt-untap-while-tapped',
    'forAsLongAsThisRemainsTapped',
  ),
];
