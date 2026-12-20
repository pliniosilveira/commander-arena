/**
 * Lowering of a static ability that gives a group "+N/+N" or keywords, given to a permanent by another static ability (Dancer's Chakrams: `Equipped creature has "Other commanders you
 * control get +2/+2 and have lifelink,"`; CR 604.1, 613.1f, 613.8). The quoted text was read as a static statement of its own (`rules/static/granted-group-static.ts`) and is bound and
 * lowered like the static ability of a card; the engine's `grantAbility` gives each resulting ability (one for the "+N/+N", one for each keyword) to the subject, which has it as its
 * own, so "other" and "you" are read against that permanent and its controller (`rules/granted-statics.ts`).
 */
import type { Ability, StaticEffect } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrAbility, IrQuotedAbility } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };
type Static = Extract<IrAbility, { kind: 'static' }>;
export type GroupStaticAbility = Extract<Ability, { kind: 'static' }> & {
  readonly static: Extract<StaticEffect, { kind: 'modifyPt' | 'grantKeyword' }>;
};

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** The abilities the quoted static ability gives to a group, or a failure at `at` when it is not one the engine runs as given. */
export function lowerGrantedGroupStatics(
  quoted: IrQuotedAbility,
  at: At,
  ctx: LowerContext,
  lowerStatic: (ability: Static, ctx: LowerContext) => LowerResult<readonly Ability[]>,
  receiverIsEquipment = false,
): LowerResult<readonly GroupStaticAbility[]> {
  const inner = quoted.ability;
  if (inner.kind !== 'static' || ctx.namedInQuotes) return failure(at);
  const missing = missingFeatures(['ability:static', 'static:grantAbility']);
  if (missing.length > 0) return failure(at, missing);
  const bound = bind(inner, {});
  if (!bound.ok || bound.ability.kind !== 'static') return failure(at);
  // Rune of Mortality (CR 301.5, 613.1f): "As long as enchanted permanent is an Equipment, it has "Equipped creature has deathtouch."": the permanent given the ability is an Equipment
  // whenever it has it, so "equipped creature" in the quotes is the creature that Equipment is attached to (the engine's `attached`, read against the permanent that has the ability).
  const own = newContext('ability', [], receiverIsEquipment ? ['Equipment'] : [], ctx.cardName);
  const lowered = lowerStatic(bound.ability, own);
  if (!lowered.ok) return failure(at, lowered.needs);
  if (own.usesX || lowered.value.length === 0) return failure(at);
  const out: GroupStaticAbility[] = [];
  for (const a of lowered.value) {
    if (
      a.kind !== 'static' ||
      (a.static.kind !== 'modifyPt' && a.static.kind !== 'grantKeyword') ||
      !(
        a.static.subject.kind === 'filter' ||
        (receiverIsEquipment &&
          a.static.subject.kind === 'attached' &&
          !('andThis' in a.static.subject && a.static.subject.andThis === true))
      ) ||
      a.condition !== undefined ||
      a.functionsIn !== undefined
    ) {
      return failure(at);
    }
    out.push(a as GroupStaticAbility);
  }
  return { ok: true, value: out, rule: at.rule };
}

export type OwnCountAbility = Extract<Ability, { kind: 'static' }> & {
  readonly static: Extract<StaticEffect, { kind: 'modifyPt' }> & {
    readonly subject: { readonly kind: 'this' };
  };
};

/**
 * `Commander creatures you own have "This creature gets +X/+0, where X is the number of creature cards in your graveyard."` (Criminal Past; CR 604.1, 613.1f, 611.3a): a counted bonus
 * that each creature of the group has as its own, `~` being that creature. The quoted text is bound and lowered like the static ability of a card (a `modifyPt` of `this`), and the
 * engine's `grantAbility` gives it to each creature of the group; "your" is read against the controller of the creature that has it now (`rules/granted-statics.ts`), so a commander
 * another player controls counts that player's graveyard. A card that names itself inside the quotes is not read: `~` would be that card, not the creature that has the ability.
 */
export function lowerGrantedOwnCountStatic(
  quoted: IrQuotedAbility,
  at: At,
  ctx: LowerContext,
  lowerStatic: (ability: Static, ctx: LowerContext) => LowerResult<readonly Ability[]>,
): LowerResult<OwnCountAbility> {
  const inner = quoted.ability;
  if (inner.kind !== 'static' || ctx.namedInQuotes) return failure(at);
  const missing = missingFeatures(['ability:static', 'static:grantAbility']);
  if (missing.length > 0) return failure(at, missing);
  const bound = bind(inner, {});
  if (!bound.ok || bound.ability.kind !== 'static') return failure(at);
  const own = newContext('ability', [], [], ctx.cardName);
  const lowered = lowerStatic(bound.ability, own);
  if (!lowered.ok) return failure(at, lowered.needs);
  const [only, ...more] = lowered.value;
  if (
    own.usesX ||
    only === undefined ||
    more.length > 0 ||
    only.kind !== 'static' ||
    only.static.kind !== 'modifyPt' ||
    only.static.subject.kind !== 'this' ||
    only.condition !== undefined ||
    only.functionsIn !== undefined
  ) {
    return failure(at);
  }
  return { ok: true, value: only as OwnCountAbility, rule: at.rule };
}
