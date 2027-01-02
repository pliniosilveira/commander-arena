/**
 * Lowerings of group 4 of the Gisa deck (issue 41, D-459 to D-461): the sentences about "it" after a return from the graveyard (Whip of Erebos), the cards exiled with a
 * permanent put onto the battlefield (Ghost Vacuum) and the reduction of the cost of the abilities of cards in a graveyard (Embalmer's Tools). "It" is read only as the object the
 * instruction before it put onto the battlefield (`ctx.movedOnto`, the engine's `moved`); after anything else the sentence is not lowered (never guessed).
 */
import type { Ability, Condition, Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility, IrClause, IrStaticEffect } from '../ir/types';
import { isGrantable, keywordKind, plainKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerCondition } from './conditions';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';

/** The objects of an "it" clause, which must be what the instruction before it put onto the battlefield. */
function movedObjects(
  clause: IrClause,
  ctx: LowerContext,
): LowerResult<readonly Effects[number][]> {
  return eachObject(
    clause,
    ctx,
    (objects) => ({ kind: 'exileIfLeaves', objects: objects as { kind: 'moved' } }),
    'objects',
    { moved: true },
  );
}

/** Whether every effect names the `moved` objects, as the engine's checks for this slice need. */
const allMoved = (effects: readonly Effect[]) =>
  effects.every((e) => 'objects' in e && (e.objects as { kind: string }).kind === 'moved');

const GRANT_FOR_GOOD: Lowering<IrClause, Effects> = {
  head: 'grantKeywordForGood',
  id: 'lower.grant-keyword-for-good',
  needs: ['effect:grantKeyword', 'selector:moved'],
  lower(clause, ctx) {
    const word = arg(clause, 'keyword');
    if (word?.kind !== 'keywordName' || word.protection !== undefined) return failure(clause);
    const kind = keywordKind(word.name);
    if (kind === undefined || !isGrantable(kind)) return failure(clause);
    // CR 611.2a, 608.2c (Feldon of the Third Path): "Create a token that's a copy of target creature card in your graveyard, ... It gains haste.": "it" of the sentence after a token
    // was made is that token (the engine's `moved`), not the target it copies. If an instruction also put an object onto the battlefield, which of the two "it" is would be a guess.
    if (ctx.tokensMade) {
      if (ctx.movedOnto !== null) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'grantKeyword',
            objects: { kind: 'moved' },
            keyword: plainKeyword(kind),
            duration: 'permanent',
          },
        ],
        rule: clause.rule,
      };
    }
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'grantKeyword',
        objects,
        keyword: plainKeyword(kind),
        duration: 'permanent',
      }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    // CR 611.2a, 608.2c (Brass-Talon Chimera): "Put a +2/+2 counter on target Chimera creature. It gains first strike.": "it" is the target of the instruction before it, and the
    // keyword stays for as long as that creature is on the battlefield (a duration of `permanent`, "This effect lasts indefinitely").
    // Only after counters were put on it: after a destroy, a tap or an exile "it" is not said of the target (near misses stay unread).
    const targetOrMoved = (e: Effect) =>
      'objects' in e &&
      ((e.objects as { kind: string }).kind === 'moved' ||
        ((e.objects as { kind: string }).kind === 'target' &&
          ctx.lastEffectKind === 'addCounters'));
    return allMoved(lowered.value) || lowered.value.every(targetOrMoved)
      ? lowered
      : failure(clause);
  },
};

const EXILE_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'exileAtEndStep',
  id: 'lower.exile-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:exile', 'selector:moved'],
  lower(clause, ctx) {
    // CR 603.7, 603.7c (Molten Echoes: "create a token that's a copy of that creature. ... Exile it at the beginning of the next end step."): "it" of the sentence after a token was
    // made is that token (the engine's `moved`). If an instruction also put an object onto the battlefield, which of the two "it" is would be a guess.
    if (ctx.tokensMade) {
      if (ctx.movedOnto !== null) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'exile', objects: { kind: 'moved' } },
          },
        ],
        rule: clause.rule,
      };
    }
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'delayedTrigger',
        at: { step: 'endStep', whose: 'each' },
        effect: { kind: 'exile', objects },
      }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    const inner = lowered.value.map((e) => (e.kind === 'delayedTrigger' ? e.effect : e));
    return allMoved(inner) ? lowered : failure(clause);
  },
};

const EXILE_AT_YOUR_UPKEEP: Lowering<IrClause, Effects> = {
  head: 'exileAtYourUpkeep',
  id: 'lower.exile-at-your-upkeep',
  needs: ['effect:delayedTrigger', 'effect:exile', 'selector:moved'],
  lower(clause, ctx) {
    // CR 603.7, 603.7c (Molten Echoes: "create a token that's a copy of that creature. ... Exile it at the beginning of your next upkeep."): "it" of the sentence after a token was
    // made is that token (the engine's `moved`). If an instruction also put an object onto the battlefield, which of the two "it" is would be a guess.
    if (ctx.tokensMade) {
      if (ctx.movedOnto !== null) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'delayedTrigger',
            at: { step: 'upkeep', whose: 'you' },
            effect: { kind: 'exile', objects: { kind: 'moved' } },
          },
        ],
        rule: clause.rule,
      };
    }
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'delayedTrigger',
        at: { step: 'upkeep', whose: 'you' },
        effect: { kind: 'exile', objects },
      }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    const inner = lowered.value.map((e) => (e.kind === 'delayedTrigger' ? e.effect : e));
    return allMoved(inner) ? lowered : failure(clause);
  },
};

/** "Return it to the command zone at the beginning of the next end step" (issue 103, CR 603.7c, 903.9): the delayed move of the `moved` commander. */
const RETURN_TO_COMMAND_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'returnToCommandAtEndStep',
  id: 'lower.return-to-command-at-end-step',
  needs: [
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:moved',
    'ability:delayedReturnToCommandZone',
  ],
  lower(clause, ctx) {
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'delayedTrigger',
        at: { step: 'endStep', whose: 'each' },
        effect: { kind: 'moveToZone', objects, to: 'command' },
      }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    const inner = lowered.value.map((e) => (e.kind === 'delayedTrigger' ? e.effect : e));
    return allMoved(inner) ? lowered : failure(clause);
  },
};

/** "Return it to your hand at the beginning of the next end step" (Nahiri, the Harbinger; CR 603.7c): the delayed move of the `moved` permanent to its owner's hand. */
const RETURN_TO_HAND_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'returnToHandAtEndStep',
  id: 'lower.return-to-hand-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'delayedTrigger',
        at: { step: 'endStep', whose: 'each' },
        effect: { kind: 'moveToZone', objects, to: 'hand' },
      }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    const inner = lowered.value.map((e) => (e.kind === 'delayedTrigger' ? e.effect : e));
    return allMoved(inner) ? lowered : failure(clause);
  },
};

/**
 * "You may put a commander you own from the command zone onto the battlefield" (issue 103, CR 903.3, 608.2d, 110.2a): the engine's `moveToZone` of a `choose` among the commanders
 * the controller owns in their command zone, onto the battlefield under their control (`optional` for "you may").
 */
const PUT_COMMANDER_FROM_COMMAND_ZONE: Lowering<IrClause, Effects> = {
  head: 'putCommanderFromCommandZone',
  id: 'lower.put-commander-from-command-zone',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseFromCommandZone'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const may = arg(clause, 'may');
    const named = arg(clause, 'objects');
    // "It" of the next sentences is this commander, once put onto the battlefield (the engine's `moved`).
    ctx.searched = named?.kind === 'noun' ? (named.ref ?? null) : null;
    const move: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'command', controller: 'you', commander: 'yours' },
        ...(clause.optional || (may?.kind === 'flag' && may.value)
          ? { optional: true as const }
          : {}),
      },
      to: 'battlefield',
    };
    return { ok: true, value: [move], rule: clause.rule };
  },
};

const EXILE_IF_LEAVES: Lowering<IrClause, Effects> = {
  head: 'exileIfLeaves',
  id: 'lower.exile-if-leaves',
  needs: ['effect:exileIfLeaves', 'selector:moved'],
  lower(clause, ctx) {
    const lowered = movedObjects(clause, ctx);
    if (!lowered.ok) return lowered;
    return allMoved(lowered.value) ? lowered : failure(clause);
  },
};

/** "Put each creature card exiled with ~ onto the battlefield under your control with a flying counter on it." */
const PUT_LINKED_EXILE: Lowering<IrClause, Effects> = {
  head: 'putLinkedExile',
  id: 'lower.put-linked-exile',
  needs: ['effect:moveToZone'],
  lower(clause) {
    const what = operand(clause, 'objects');
    const to = arg(clause, 'to');
    if (what?.kind !== 'noun' || what.det !== 'linkedExile' || to?.kind !== 'zoneSpec') {
      return failure(clause);
    }
    if (to.zone !== 'battlefield' || to.whose !== 'you') return failure(clause);
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    // The cards are described by what they are: the engine reads them in exile, whoever controls the permanent.
    const { zone: _zone, controller: _controller, ...card } = filter.value as ObjectFilter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'linkedExile', filter: card },
          to: 'battlefield',
          controller: 'you',
          ...(to.counters === undefined ? {} : { withCounters: { ...to.counters } }),
        },
      ],
      rule: clause.rule,
    };
  },
};

export const GISA_G4_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  GRANT_FOR_GOOD,
  EXILE_AT_END_STEP,
  EXILE_AT_YOUR_UPKEEP,
  RETURN_TO_COMMAND_AT_END_STEP,
  RETURN_TO_HAND_AT_END_STEP,
  PUT_COMMANDER_FROM_COMMAND_ZONE,
  EXILE_IF_LEAVES,
  PUT_LINKED_EXILE,
];

type Static = Extract<IrAbility, { kind: 'static' }>;

function staticFailure(ability: Static, needs: LowerFailure['needs'] = []): LowerFailure {
  return { ok: false, needs, at: ability.span, rule: ability.rule };
}

/**
 * "Activated abilities of creature cards in your graveyard cost {1} less to activate." (D-461, CR 601.2f, 118.7, 113.6b): the engine's `abilityCostReduction` of the
 * abilities of the cards of the kind in the graveyard of the controller of the permanent. A statement with a condition, a second effect or a second subject is not this one.
 */
export function lowerGraveyardAbilityCostReduction(
  ability: Static,
  effect: Extract<IrStaticEffect, { kind: 'graveyardAbilityCostReduction' }>,
  more: number,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  // "As long as you control your commander, ..." (Convergence of Dominion, CR 611.3a): the engine reads the condition as the ability is activated; the other shapes have none.
  if (more > 0 || statement.also !== undefined) return staticFailure(ability);
  if (statement.condition !== undefined && effect.minTotal === undefined) {
    return staticFailure(ability);
  }
  const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
  if (blocked.length > 0) return staticFailure(ability, blocked);
  let condition: Condition | undefined;
  if (statement.condition !== undefined) {
    const lowered = lowerCondition(statement.condition, false, ctx);
    if (!lowered.ok) return lowered;
    condition = lowered.value;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'abilityCostReduction',
          abilities: 'ofObjects',
          objects: {
            zone: 'graveyard',
            ...(effect.types.length === 0 ? {} : { types: [...effect.types] as never }),
            controller: 'you',
          },
          amount: effect.amount,
          ...(effect.minTotal === undefined ? {} : { minTotal: effect.minTotal }),
        },
        ...(condition === undefined ? {} : { condition }),
      },
    ],
    rule: ability.rule,
  };
}
