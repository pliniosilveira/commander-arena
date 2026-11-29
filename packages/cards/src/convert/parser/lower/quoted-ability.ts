/** Lower an activated or triggered ability granted to a permanent (CR 613.1f). */
import type { Ability } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrAbility, IrQuotedAbility } from '../ir/types';
import type { FeatureRef } from './features';
import { lateLowerers } from './late';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };
type Granted = Extract<Ability, { kind: 'activated' | 'triggered' }>;

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/**
 * Read a quoted ability as the abilities of the creature that receives it: one, or (Astrologian's Planisphere, CR 603.2c: "Whenever you cast a noncreature spell and whenever you draw
 * your third card each turn, ..." is two triggered abilities that share the effect) one for each event of a triggered ability that two events cause.
 */
export function lowerQuotedGrantedAbilities(
  quoted: IrQuotedAbility,
  at: At,
  ctx: LowerContext,
  sourceTypes: readonly string[] = ['creature'],
): LowerResult<readonly Granted[]> {
  const inner: IrAbility = quoted.ability;
  if (inner.kind !== 'activated' && inner.kind !== 'triggered') return failure(at);
  const bound = bind(inner, {});
  if (!bound.ok) return failure(at);
  const own = newContext('ability', sourceTypes, ctx.faceSubtypes, ctx.cardName);
  const lowerers = lateLowerers();
  if (lowerers === null) return failure(at);
  const lowered =
    bound.ability.kind === 'triggered'
      ? lowerers.triggered(bound.ability, own)
      : bound.ability.kind === 'activated'
        ? lowerers.activated(bound.ability, own)
        : null;
  if (lowered === null) return failure(at);
  if (!lowered.ok) return failure(at, lowered.needs);
  const granted: Granted[] = [];
  for (const one of lowered.value) {
    if (one.kind !== 'activated' && one.kind !== 'triggered') return failure(at);
    granted.push(one);
  }
  return granted.length === 0 ? failure(at) : { ok: true, value: granted, rule: at.rule };
}

/** Read a quoted ability as an ability of the creature that receives it. */
export function lowerQuotedGrantedAbility(
  quoted: IrQuotedAbility,
  at: At,
  ctx: LowerContext,
  sourceTypes: readonly string[] = ['creature'],
  /** The ability is given by a resolving spell (`grantAbility` until end of turn): "the player who cast ¤" is that spell's caster (Hellish Rebuke). */
  bySpell = false,
): LowerResult<Granted> {
  const inner: IrAbility = quoted.ability;
  if (inner.kind !== 'activated' && inner.kind !== 'triggered') return failure(at);
  const bound = bind(inner, {});
  if (!bound.ok) return failure(at);
  const own = newContext('ability', sourceTypes, ctx.faceSubtypes, ctx.cardName);
  own.spellGrant = bySpell;
  const lowerers = lateLowerers();
  if (lowerers === null) return failure(at);
  const lowered =
    bound.ability.kind === 'triggered'
      ? lowerers.triggered(bound.ability, own)
      : bound.ability.kind === 'activated'
        ? lowerers.activated(bound.ability, own)
        : null;
  if (lowered === null) return failure(at);
  if (!lowered.ok) return failure(at, lowered.needs);
  const [only, ...more] = lowered.value;
  if (only === undefined || more.length > 0) return failure(at);
  return only.kind === 'activated' || only.kind === 'triggered'
    ? { ok: true, value: only, rule: at.rule }
    : failure(at);
}

/**
 * Read a quoted mana ability ("{T}: Add one mana of any color.") granted to a group (issue 145, Song of Freyalise; CR 605.1a, 613.1f): lowered like the activated ability of a card,
 * through the late-bound lowerers so this module does not import the activated ability lowering (which reaches the effect lowerings and so this file), and only a mana ability is given.
 */
export function lowerQuotedGrantedManaAbility(
  quoted: IrQuotedAbility,
  at: At,
  sourceTypes: readonly string[],
  ctx: LowerContext,
): LowerResult<Extract<Ability, { kind: 'mana' }>> {
  const inner: IrAbility = quoted.ability;
  if (inner.kind !== 'activated') return failure(at);
  const bound = bind(inner, {});
  if (!bound.ok || bound.ability.kind !== 'activated') return failure(at);
  const own = newContext('ability', sourceTypes, ctx.faceSubtypes, ctx.cardName);
  const lowerers = lateLowerers();
  if (lowerers === null) return failure(at);
  const lowered = lowerers.activated(bound.ability, own);
  if (!lowered.ok) return failure(at, lowered.needs);
  const [only, ...more] = lowered.value;
  return only?.kind === 'mana' && more.length === 0
    ? { ok: true, value: only, rule: at.rule }
    : failure(at);
}
