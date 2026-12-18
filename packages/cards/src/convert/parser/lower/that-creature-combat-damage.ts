/**
 * "When ~ enters, target creature you control can't be blocked this turn. Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield
 * under its owner's control." (Long River Lurker; CR 603.7, 603.7c, 510.2, 514.2): the second sentence is what a delayed triggered ability does, about the creature the one target slot
 * before it chose (the engine's `delayedCombatDamage` of that target, `to` `any`, `until` `endOfTurn`): it triggers once in each combat damage step in which that creature deals combat
 * damage, to a player, a planeswalker, a battle or a creature (CR 510.2). "It" is that creature (`triggerSubject`). The sentence names no target of its own; a test or a "where X" in it is
 * not read, and its one "you may" is read only for a flicker ("you may exile it. If you do, return it ...", CR 603.5, 608.2c): the exile is offered and the return follows only when it was
 * done.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrSentence } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { DelayedDeps } from './monarch-delayed';
import type { LowerContext, LowerFailure } from './types';

/** What the delayed ability needs of the engine. */
export const THAT_CREATURE_COMBAT_DAMAGE_NEEDS: readonly FeatureRef[] = [
  'effect:delayedCombatDamage',
  'selector:target',
  'selector:triggerSubject',
];

/** The same with the offered flicker: the offer, and the return when the exile was done. */
const OFFERED_FLICKER_NEEDS: readonly FeatureRef[] = [
  'effect:may',
  'effect:conditional',
  'condition:didPrevious',
];

type Result = { readonly effect: Effect } | { readonly failed: LowerFailure };

/** "Whenever that creature deals combat damage this turn, ..." after a target slot of one creature (Long River Lurker). */
export function lowerThatCreatureCombatDamageTurn(
  sentence: IrSentence,
  ctx: LowerContext,
  deps: DelayedDeps,
): Result {
  const refused = { failed: deps.refuse(sentence) };
  const blocked = missingFeatures(THAT_CREATURE_COMBAT_DAMAGE_NEEDS);
  if (blocked.length > 0) return { failed: { ...deps.refuse(sentence), needs: blocked } };
  const slots = ctx.targets.filter(
    (t) => t.what.kind === 'object' && (t.what.filter.types ?? []).includes('creature'),
  );
  const [slot] = slots;
  if (slots.length !== 1 || slot === undefined || ctx.targets.length !== 1) return refused;
  if ((slot.max ?? 1) !== 1 || (slot.min ?? 1) !== 1) return refused;
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.condition !== undefined)
  ) {
    return refused;
  }
  const [only, ...more] = sentence.clauses;
  // CR 603.5, 608.2c: "you may exile it. If you do, return it ..." (one flicker clause the sentence reader joined): the exile is offered, and the return runs only when it was done.
  const offeredFlicker = only?.verb === 'flicker' && only.optional && more.length === 0;
  if (!offeredFlicker && sentence.clauses.some((c) => c.optional)) return refused;
  if (offeredFlicker) {
    const offer = missingFeatures(OFFERED_FLICKER_NEEDS);
    if (offer.length > 0) return { failed: { ...deps.refuse(sentence), needs: offer } };
  }
  const before = ctx.targets.length;
  const lowered = deps.lowerClauses(
    sentence.clauses.map((c) => ({ ...c, optional: false })),
    ctx,
  );
  if (!lowered.ok) return { failed: lowered };
  // What the ability does reads nothing the spell chose (CR 603.7c): no target of its own.
  if (ctx.targets.length !== before) return refused;
  let effect = deps.oneEffect(lowered.value);
  if (offeredFlicker) {
    const [exile, back, ...rest] = lowered.value;
    if (exile?.kind !== 'exile' || back?.kind !== 'moveToZone' || rest.length > 0) return refused;
    effect = {
      kind: 'sequence',
      effects: [
        { kind: 'may', effect: exile },
        { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: back },
      ],
    };
  }
  return {
    effect: {
      kind: 'delayedCombatDamage',
      objects: { kind: 'target', id: slot.id },
      to: 'any',
      until: 'endOfTurn',
      effect,
    },
  };
}
