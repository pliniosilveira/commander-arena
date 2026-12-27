/**
 * Lowerings of the effects that attach "any number of" Auras and Equipment to the permanent with the ability (CR 701.3, 303.4f, 608.2d): "attach any number of Auras and Equipment you
 * control to it" and "attach to it any number of Auras on the battlefield" are the engine's `attachChosen` (the controller chooses as the effect resolves, and what could not be attached
 * is not offered); "put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand" is its `moveToZone` of a choice among the
 * Aura cards of both places, entering attached to the permanent.
 */
import type { Effect, ObjectFilter, ObjectRef } from '@commander-arena/engine';
import type { IrClause, IrNoun } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { objectRefOf, recipientOf } from './nouns';
import type { LowerContext, Lowering, LowerResult } from './types';

/** The permanent with the ability that "it" or `~` names: refused for any other object (the pronoun of a trigger about another permanent, a target, a token). */
function hostOf(clause: IrClause, ctx: LowerContext): LowerResult<IrNoun> {
  const host = operand(clause, 'host');
  if (host?.kind !== 'noun' || ctx.selfGone || ctx.owner !== 'ability') return failure(clause);
  const ref = objectRefOf(host, ctx);
  if (!ref.ok) return ref;
  if (ref.value.kind !== 'this') return failure(clause);
  return { ok: true, value: host, rule: clause.rule };
}

/** Ardenn: the one target that gets them ("target creature", "target permanent or player"), the permanent with the ability, or a refusal. */
function chosenHostOf(clause: IrClause, ctx: LowerContext): LowerResult<ObjectRef> {
  const host = operand(clause, 'host');
  if (host?.kind !== 'noun' || ctx.owner !== 'ability') return failure(clause);
  if (host.det !== 'target') {
    const self = hostOf(clause, ctx);
    return self.ok ? { ok: true, value: { kind: 'this' }, rule: clause.rule } : self;
  }
  if (host.upTo || host.plural) return failure(clause);
  // "Target permanent or player" declares a target that is either, so its reference reads both.
  const ref =
    host.filter.player === undefined ? objectRefOf(host, ctx) : recipientOf(host, ctx);
  if (!ref.ok) return ref;
  return ref.value.kind === 'target'
    ? { ok: true, value: { kind: 'target', id: ref.value.id }, rule: clause.rule }
    : failure(clause);
}

const ATTACH_ANY_NUMBER: Lowering<IrClause, Effects> = {
  head: 'attachAnyNumberToSource',
  id: 'lower.attach-any-number',
  needs: ['effect:attachChosen'],
  // "You may attach any number of ..." is the choice of none to all that the engine's `attachChosen` asks: no yes-or-no question before it.
  acceptsOptional: true,
  lower(clause, ctx) {
    const what = arg(clause, 'what');
    if (what?.kind !== 'name') return failure(clause);
    const host = chosenHostOf(clause, ctx);
    if (!host.ok) return host;
    const blocked = missingFeatures(this.needs);
    if (blocked.length > 0) return failure(clause, blocked);
    const filter: ObjectFilter =
      what.name === 'auras:battlefield'
        ? { subtypes: ['Aura'] }
        : what.name === 'auras and equipment:you'
          ? { controller: 'you', anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }] }
          : what.name === 'auras:you'
            ? { controller: 'you', subtypes: ['Aura'] }
            : { subtypes: [] };
    if (filter.subtypes?.length === 0) return failure(clause);
    const effect: Effect = { kind: 'attachChosen', filter, to: host.value };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const PUT_AURAS_ATTACHED_TO_IT: Lowering<IrClause, Effects> = {
  head: 'putAurasAttachedToIt',
  id: 'lower.put-auras-attached-to-it',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:attachedCardChoice'],
  // "You may put ... any number of Aura cards" is the choice of none to all that `optional` and `anyNumber` ask: no yes-or-no question before it.
  acceptsOptional: true,
  lower(clause, ctx) {
    const host = hostOf(clause, ctx);
    if (!host.ok) return host;
    const blocked = missingFeatures([...this.needs, 'ability:chooseAlsoGraveyard']);
    if (blocked.length > 0) return failure(clause, blocked);
    const effect: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
        alsoGraveyard: true,
        anyNumber: true,
        optional: true,
      },
      to: 'battlefield',
      controller: 'you',
      attachTo: { kind: 'this' },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const ATTACH_ANY_NUMBER_LOWERINGS = [ATTACH_ANY_NUMBER, PUT_AURAS_ATTACHED_TO_IT];
