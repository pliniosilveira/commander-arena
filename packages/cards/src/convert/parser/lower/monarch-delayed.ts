/**
 * Lowering of the two delayed abilities of the Wakanda Forever deck's monarch cards (CR 603.7, 603.7c, 514.2):
 * - Okoye, Mighty and Adored: "Whenever that creature attacks the monarch this turn, it gains double strike and trample until end of turn." (`thatCreatureAttacksMonarchTurn`), the
 *   engine's `delayedAttacksPlayerWith` about the one creature the target slot before it chose.
 * - Fight for the Throne: "When the creature an opponent controls dies this turn, if you control your commander, you become the monarch." (`thatCreatureDiesTurn`), the engine's
 *   `delayedDies` with an intervening "if" (CR 603.4) about the creature the one target slot of an opponent's creature chose.
 * The sentence names no target of its own, and a test, a "you may" or a "where X" in it is not read inside it.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause, IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { lowerCondition } from './conditions';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerContext, LowerFailure, LowerResult } from './types';

/** What a delayed ability of the sentence needs of the rest of the lowering (the sentence module's own helpers). */
export interface DelayedDeps {
  readonly lowerClauses: (clauses: readonly IrClause[], ctx: LowerContext) => LowerResult<Effects>;
  readonly refuse: (sentence: IrSentence) => LowerFailure;
  readonly oneEffect: (effects: readonly Effect[]) => Effect;
}

/** What each delayed ability needs of the engine. */
export const THAT_CREATURE_ATTACKS_MONARCH_NEEDS: readonly FeatureRef[] = [
  'effect:delayedAttacksPlayerWith',
  'selector:target',
  'selector:triggerSubject',
];
export const TARGET_CREATURE_DIES_NEEDS: readonly FeatureRef[] = [
  'effect:delayedDies',
  'selector:target',
];
export const THAT_CREATURE_DIES_NEEDS: readonly FeatureRef[] = [
  'effect:delayedDies',
  'selector:target',
];

type Result = { readonly effect: Effect } | { readonly failed: LowerFailure };

/** The effect a delayed ability does: the clauses of the sentence, with no target of their own (CR 603.7c: nothing the spell chose is left to name later). */
function inner(
  sentence: IrSentence,
  ctx: LowerContext,
  deps: DelayedDeps,
  needs: readonly FeatureRef[],
): { readonly effect: Effect } | { readonly failed: LowerFailure } {
  const blocked = missingFeatures(needs);
  if (blocked.length > 0) return { failed: { ...deps.refuse(sentence), needs: blocked } };
  if (
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.reflexive === true ||
    sentence.instead === true ||
    sentence.clauses.some((c) => c.optional || c.condition !== undefined)
  ) {
    return { failed: deps.refuse(sentence) };
  }
  const before = ctx.targets.length;
  const lowered = deps.lowerClauses(sentence.clauses, ctx);
  if (!lowered.ok) return { failed: lowered };
  if (ctx.targets.length !== before) return { failed: deps.refuse(sentence) };
  return { effect: deps.oneEffect(lowered.value) };
}

/** "Whenever that creature attacks the monarch this turn, ..." after a target slot of one creature (Okoye, Mighty and Adored). */
export function lowerThatCreatureAttacksMonarch(
  sentence: IrSentence,
  ctx: LowerContext,
  deps: DelayedDeps,
): Result {
  const slots = ctx.targets.filter(
    (t) => t.what.kind === 'object' && (t.what.filter.types ?? []).includes('creature'),
  );
  const [slot] = slots;
  if (slots.length !== 1 || slot === undefined || ctx.targets.length !== 1) {
    return { failed: deps.refuse(sentence) };
  }
  if ((slot.max ?? 1) !== 1 || (slot.min ?? 1) !== 1) return { failed: deps.refuse(sentence) };
  const body = inner(sentence, ctx, deps, THAT_CREATURE_ATTACKS_MONARCH_NEEDS);
  if ('failed' in body) return body;
  return {
    effect: {
      kind: 'delayedAttacksPlayerWith',
      objects: { kind: 'target', id: slot.id },
      designation: 'monarch',
      effect: body.effect,
    },
  };
}

/** "When the creature an opponent controls dies this turn, if you control your commander, ..." after a target slot of an opponent's creature (Fight for the Throne). */
export function lowerThatCreatureDies(
  sentence: IrSentence,
  ctx: LowerContext,
  deps: DelayedDeps,
): Result {
  const slots = ctx.targets.filter(
    (t) =>
      t.what.kind === 'object' &&
      (t.what.filter.types ?? []).includes('creature') &&
      t.what.filter.controller === 'opponent',
  );
  const [slot] = slots;
  if (slots.length !== 1 || slot === undefined) return { failed: deps.refuse(sentence) };
  if ((slot.max ?? 1) !== 1 || (slot.min ?? 1) !== 1) return { failed: deps.refuse(sentence) };
  const body = inner(sentence, ctx, deps, THAT_CREATURE_DIES_NEEDS);
  if ('failed' in body) return body;
  const test = sentence.delayed?.interveningIf;
  // Without a test the delayed ability only returns a card (Together Forever); any other effect of it needs the test of its lead.
  if (test === undefined) return { failed: deps.refuse(sentence) };
  const condition = lowerCondition(test, false, ctx);
  if (!condition.ok) return { failed: condition };
  return {
    effect: {
      kind: 'delayedDies',
      objects: { kind: 'target', id: slot.id },
      interveningIf: condition.value,
      effect: body.effect,
    },
  };
}

/**
 * "{T}: ~ deals 1 damage to target creature you don't control. When that creature dies this turn, you get an experience counter." (Kelsien, the Plague; CR 603.7, 603.7c, 700.4, 514.2): after
 * a target slot of one creature, a delayed triggered ability of the controller that triggers once if that creature dies before the end of the turn (the engine's `delayedDies`, about
 * that object only). The creature need not be a legal target any more as it dies, and the ability is created only if the target was still legal as the ability resolved, as the instruction
 * before it ran. What it does names no target of its own.
 */
export function lowerTargetCreatureDies(
  sentence: IrSentence,
  ctx: LowerContext,
  deps: DelayedDeps,
): Result {
  const [slot] = ctx.targets;
  if (
    ctx.targets.length !== 1 ||
    slot === undefined ||
    slot.what.kind !== 'object' ||
    !(slot.what.filter.types ?? []).includes('creature') ||
    (slot.max ?? 1) !== 1 ||
    (slot.min ?? 1) !== 1
  ) {
    return { failed: deps.refuse(sentence) };
  }
  const body = inner(sentence, ctx, deps, TARGET_CREATURE_DIES_NEEDS);
  if ('failed' in body) return body;
  return {
    effect: { kind: 'delayedDies', objects: { kind: 'target', id: slot.id }, effect: body.effect },
  };
}
