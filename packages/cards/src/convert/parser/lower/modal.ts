/**
 * Modal spells and abilities (stage P19, D-105, D-114; CR 700.2): "Choose one —" and its bullets. The
 * engine's `modes` are two to eight small spells in printed order, each with its own targets (their ids
 * unique across the modes, which the binding pass numbers) and its own effect, and `chooseModes` says how
 * many are chosen. A spell keeps no effect or targets of its own; a triggered or activated ability keeps
 * `effect` as the empty sequence and no targets (`ast/validate-modes.ts`). Each bullet is lowered with
 * the sentence rules of a spell, in a context of its own; everything one mode needs is checked as it is
 * lowered, so a mode the engine cannot run refuses the whole text, with the feature it needs.
 */
import {
  type Effect,
  isValidManaSymbol,
  type ModeChoice,
  type SpellMode,
} from '@commander-arena/engine';
import type { IrModes } from '../ir/types';
import { lowerCondition } from './conditions';
import { type FeatureRef, missingFeatures } from './features';
import { lowerSentences } from './sentences';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

/** The engine's own limits (`MAX_MODES` in `ast/validate-modes.ts`; fewer than two is not a choice). */
const MIN_MODES = 2;
const MAX_MODES = 8;

export interface LoweredModes {
  readonly modes: readonly SpellMode[];
  readonly chooseModes: ModeChoice;
  /** True when a mode read X: the spell or ability needs an X to read (CR 107.3a). */
  readonly usesX: boolean;
}

/** The ability-level feature a modal spell or ability needs, for the dimension test. */
export const MODAL_NEEDS: readonly FeatureRef[] = ['ability:modal'];

/** What "you may choose two" and "each mode must target a different player" need (CR 700.2b, 700.2d): the engine's `ModeChoice.allOrNone` and `differentTargets`. */
export const MODE_CHOICE_NEEDS: readonly FeatureRef[] = [
  'ability:modeAllOrNone',
  'ability:modeDifferentTargets',
];

/** What a mode with a cost listed before its effect needs (D-433): the engine's `SpellMode.cost`. */
export const MODE_COST_NEEDS: readonly FeatureRef[] = ['ability:modeCost'];

function refuse(modal: IrModes, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: modal.span, rule: modal.rule };
}

/** The mode's text for the player: the bullet as written, with `~` replaced by the card's name. */
function textOf(text: string, ctx: LowerContext): string {
  return ctx.cardName === '' ? text : text.split('~').join(ctx.cardName);
}

/**
 * Lowers the modes of a modal text. `ctx` is the context of the spell or ability: what it already
 * knows (`selfGone`, `itIsSelf`, `thatPlayer`) is shared by every mode, while targets, the removed
 * objects and X are tracked per mode (the mode's own context), and X is reported in `usesX`.
 */
export function lowerModes(
  modal: IrModes,
  ctx: LowerContext,
  /** True for a spell: only its modes may have a cost listed before the effect (Tiered, D-433, CR 700.2h). */
  allowModeCosts = false,
  /** True for a triggered ability: only it may choose no mode ("choose up to one", D-524, CR 700.2b: the ability is removed from the stack). */
  triggered = false,
): LowerResult<LoweredModes> {
  const count = modal.modes.length;
  const { choose } = modal;
  if (count < MIN_MODES || count > MAX_MODES) return refuse(modal);
  // "One or both" and "may choose both instead" are about two modes (CR 700.2).
  if (choose.exactly !== undefined && choose.exactly !== count) return refuse(modal);
  const max = choose.max === 'all' ? count : choose.max;
  // CR 700.2d (D-344): a repeatable choice may be for more modes than there are, and "up to" has a minimum of 0.
  const repeatable = choose.repeatable === true;
  // Only a spell announces X for its modes.
  if (choose.countIsX === true && ctx.owner !== 'spell') return refuse(modal);
  if (
    choose.min < (repeatable || triggered ? 0 : 1) ||
    choose.min > max ||
    (!repeatable && max > count)
  ) {
    return refuse(modal);
  }
  // CR 700.2b: "you may choose two" can choose no mode, which only a triggered ability may (it is removed from the stack).
  if (choose.allOrNone === true && (!triggered || choose.min !== 0 || max < 2 || repeatable)) {
    return refuse(modal);
  }
  if (choose.allOrNone === true || choose.differentTargets === true) {
    const unrunnable = missingFeatures(
      MODE_CHOICE_NEEDS.filter((ref) =>
        ref === 'ability:modeAllOrNone'
          ? choose.allOrNone === true
          : choose.differentTargets === true,
      ),
    );
    if (unrunnable.length > 0) return refuse(modal, unrunnable);
  }
  // CR 700.2 "choose one at random": the engine draws the mode as a triggered ability goes on the stack, so only a triggered ability may say it.
  if (choose.random === true) {
    if (!triggered || choose.min !== 1 || max !== 1 || repeatable) return refuse(modal);
    const unrunnable = missingFeatures([
      'ability:modeRandom',
      ...(choose.randomUnlessDiscarded === true
        ? (['ability:modeRandomUnlessDiscarded'] as const)
        : []),
    ]);
    if (unrunnable.length > 0) return refuse(modal, unrunnable);
  } else if (choose.randomUnlessDiscarded === true) {
    return refuse(modal);
  }
  // Riku of Many Paths (CR 700.2, 700.2b): "choose up to X, where X is the number of times you chose a mode for that spell": only a triggered ability may choose none, and its trigger
  // must be the cast of a spell (the caller checks the trigger; the engine's `validateCard` too).
  if (choose.maxTriggerSpellModes === true) {
    if (!triggered || choose.min !== 0 || repeatable || choose.widen !== undefined) {
      return refuse(modal);
    }
    const unrunnable = missingFeatures(['ability:modeMaxTriggerSpellModes']);
    if (unrunnable.length > 0) return refuse(modal, unrunnable);
  }
  // "You may choose two instead" (D-297): the widened maximum is more than the usual one and no more than the number of modes.
  const widened = choose.widenTo ?? count;
  if (choose.widenTo !== undefined && (widened <= max || widened > count)) return refuse(modal);
  const blocked = missingFeatures(MODAL_NEEDS);
  if (blocked.length > 0) return refuse(modal, blocked);
  // CR 700.2i: the symbols of a pawprint bullet are what the mode takes of the choice, not a cost.
  let pawprints: number[] | undefined;
  if (choose.pawprints === true) {
    if (!allowModeCosts || !repeatable || modal.costs?.length !== count) return refuse(modal);
    if (modal.costs.some((symbols) => symbols.some((s) => s !== 'P'))) return refuse(modal);
    pawprints = modal.costs.map((symbols) => symbols.length);
  }
  // Tiered (D-433, CR 702.183a, 700.2h): the cost of each mode is an additional cost of the spell, mana only, one mode chosen (the engine's `SpellMode.cost`).
  if (modal.costs !== undefined && choose.pawprints !== true) {
    if (!allowModeCosts || modal.costs.length !== count) return refuse(modal);
    const unrunnable = missingFeatures(MODE_COST_NEEDS);
    if (unrunnable.length > 0) return refuse(modal, unrunnable);
    if (modal.costs.some((symbols) => symbols.some((s) => s === 'X' || !isValidManaSymbol(s)))) {
      return refuse(modal);
    }
    if (choose.repeatable === true) return refuse(modal);
  }

  let maxIf: ModeChoice['maxIf'];
  if (choose.widen !== undefined) {
    // "If you control a commander as you cast ~, you may choose both instead": all the modes (two); "you may choose two instead" (D-297): that many.
    const condition = lowerCondition(choose.widen);
    if (!condition.ok) return condition;
    if (count <= max) return refuse(modal);
    maxIf = { condition: condition.value, max: widened };
  }

  const modes: SpellMode[] = [];
  let usesX = false;
  for (const [i, body] of modal.modes.entries()) {
    const mode = newContext(ctx.owner, ctx.faceTypes, ctx.faceSubtypes, ctx.cardName);
    mode.text = ctx.text;
    mode.selfGone = ctx.selfGone;
    mode.itIsSelf = ctx.itIsSelf;
    mode.selfCast = ctx.selfCast;
    mode.thatPlayer = ctx.thatPlayer;
    mode.enchantedPlayerTrigger = ctx.enchantedPlayerTrigger;
    mode.attachedTrigger = ctx.attachedTrigger;
    mode.entersTrigger = ctx.entersTrigger;
    mode.tapsTrigger = ctx.tapsTrigger;
    // CR 508.4: a mode of a trigger about the creatures you attack with may create a token "tapped and attacking".
    mode.attackBatchPlayer = ctx.attackBatchPlayer;
    const lowered = lowerSentences(body.sentences, mode);
    if (!lowered.ok) return lowered;
    const [only] = lowered.value;
    if (only === undefined) return refuse(modal);
    const effect: Effect =
      lowered.value.length === 1 ? only : { kind: 'sequence', effects: [...lowered.value] };
    usesX = usesX || mode.usesX;
    const cost = choose.pawprints === true ? undefined : modal.costs?.[i];
    modes.push({
      text: textOf(modal.texts[i] ?? '', ctx),
      ...(cost === undefined ? {} : { cost: [{ kind: 'mana' as const, symbols: [...cost] }] }),
      ...(mode.targets.length > 0 ? { targets: [...mode.targets] } : {}),
      effect,
    });
  }
  const chooseModes: ModeChoice = {
    min: choose.min,
    max,
    ...(maxIf === undefined ? {} : { maxIf }),
    // "Choose one that hasn't been chosen this turn" (stage P34, D-152): only a triggered ability may say it (`validateCard`).
    ...(choose.notRepeatedThisTurn === true ? { notRepeatedThisTurn: true as const } : {}),
    ...(choose.notRepeatedBySource === true ? { notRepeatedBySource: true as const } : {}),
    // "You may choose the same mode more than once" (D-344, CR 700.2d): the modes chosen are a multiset.
    ...(repeatable ? { repeatable: true as const } : {}),
    // "Choose X" (CR 107.3): the number of modes is the X of a spell's cost.
    ...(choose.countIsX === true ? { countIsX: true as const } : {}),
    ...(pawprints === undefined ? {} : { pawprints }),
    ...(choose.allOrNone === true ? { allOrNone: true as const } : {}),
    ...(choose.random === true ? { random: true as const } : {}),
    ...(choose.randomUnlessDiscarded === true ? { randomUnlessDiscarded: true as const } : {}),
    ...(choose.differentTargets === true ? { differentTargets: true as const } : {}),
    ...(choose.maxTriggerSpellModes === true ? { maxTriggerSpellModes: true as const } : {}),
  };
  return { ok: true, value: { modes, chooseModes, usesX }, rule: modal.rule };
}

/** The empty `effect` of a modal triggered or activated ability (D-114): its effects are in the modes. */
export const NO_EFFECT: Effect = { kind: 'sequence', effects: [] };
