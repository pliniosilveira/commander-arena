/**
 * Lowerings of the cards that give the instants and sorceries of a graveyard flashback with the cost equal to their mana cost (CR 702.34a, 118.9): the static ability of a permanent
 * (`grantFlashbackToGraveyardCards`, CR 613.1f) and the effect of a spell that does it until end of turn (`gainFlashbackFromManaCost`, CR 611.2a, 611.2c).
 */
import type { Ability, Condition, Cost, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility, IrClause, IrNoun, IrStaticEffect } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerFailure, Lowering, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type GraveyardFlashback = Extract<IrStaticEffect, { kind: 'graveyardFlashback' }>;

export function isGraveyardFlashbackStatic(effect: IrStaticEffect): effect is GraveyardFlashback {
  return effect.kind === 'graveyardFlashback';
}

const staticFailure = (node: Static, needs: readonly FeatureRef[] = []): LowerFailure => ({
  ok: false,
  needs,
  at: node.span,
  rule: node.rule,
});

/**
 * The cards of a graveyard that get the flashback, by what they are (`lowerFilter` of the noun the rule built: card types only, no zone and no controller, which the engine's nodes
 * refuse). Null when the filter says anything else.
 */
function cardsOf(noun: IrNoun): LowerResult<ObjectFilter> {
  const filter = lowerFilter(noun);
  if (!filter.ok) return filter;
  const { zone, controller, owner, ...rest } = filter.value;
  void zone;
  void controller;
  void owner;
  return { ok: true, value: rest, rule: noun.rule };
}

/** "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost.": a statement about the graveyard of the controller, with no condition of its own. */
export function lowerGraveyardFlashbackStatic(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    !isGraveyardFlashbackStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'you' ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return staticFailure(ability);
  }
  // CR 611.3a, 613.8 (Return the Past): "During your turn, ..." is the one condition read; the engine looks at it as casting is decided, which no layer changes.
  let condition: Condition | undefined;
  if (statement.condition !== undefined) {
    ctx.staticCondition = true;
    ctx.staticSubjectIsSelf = false;
    const lowered = lowerCondition(statement.condition, true, ctx);
    ctx.staticCondition = false;
    if (!lowered.ok) return lowered;
    if (lowered.value.kind !== 'yourTurn') return staticFailure(ability);
    condition = lowered.value;
  }
  const blocked = missingFeatures([
    'ability:static',
    'static:grantFlashbackToGraveyardCards',
    ...(condition === undefined
      ? []
      : (['ability:staticCondition', 'condition:yourTurn'] as const)),
  ]);
  if (blocked.length > 0) return staticFailure(ability, blocked);
  const what = cardsOf(effect.cards);
  if (!what.ok) return what;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: { kind: 'grantFlashbackToGraveyardCards', what: what.value },
        ...(condition === undefined ? {} : { condition }),
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 611.2a, 611.2c): the engine's
 * `gainFlashbackFromManaCost`, the cards fixed as the effect resolves.
 */
const GAIN_FLASHBACK_FROM_MANA_COST: Lowering<IrClause, Effects> = {
  head: 'gainFlashbackFromManaCost',
  id: 'lower.gain-flashback-from-mana-cost',
  needs: ['effect:gainFlashbackFromManaCost', 'duration:untilEndOfTurn'],
  lower(clause) {
    const cards = operand(clause, 'cards');
    if (cards?.kind !== 'noun') return failure(clause);
    const what = cardsOf(cards);
    if (!what.ok) return what;
    return {
      ok: true,
      value: [{ kind: 'gainFlashbackFromManaCost', what: what.value, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

/**
 * "Target instant or sorcery card in your graveyard gains jump-start until end of turn" (Filigree Racer; CR 702.133a, 611.2a): the engine's `gainJumpStart` on the target card, for the
 * rest of the turn. The card is a target of the controller's own graveyard.
 */
const GAIN_JUMP_START: Lowering<IrClause, Effects> = {
  head: 'gainJumpStart',
  id: 'lower.gain-jump-start',
  needs: ['effect:gainJumpStart', 'selector:target', 'duration:untilEndOfTurn'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    return eachObject(clause, ctx, (selected) => ({
      kind: 'gainJumpStart',
      objects: selected,
      duration: 'untilEndOfTurn',
    }));
  },
};

/**
 * "Target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 611.2a): the engine's
 * `gainFlashbackToTarget` on the target card, for the rest of the turn.
 */
const GAIN_FLASHBACK_TO_TARGET: Lowering<IrClause, Effects> = {
  head: 'gainFlashbackToTarget',
  id: 'lower.gain-flashback-to-target',
  needs: ['effect:gainFlashbackToTarget', 'selector:target', 'duration:untilEndOfTurn'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    const named = arg(clause, 'cost');
    let cost: readonly Cost[] | undefined;
    if (named !== undefined) {
      // The Fugitive Doctor (CR 702.34a): the flashback cost the effect names.
      if (named.kind !== 'costList' || named.costs.length !== 1) return failure(clause);
      const [only] = named.costs;
      const lowered = only === undefined ? null : lowerCost(only);
      if (lowered === null) return failure(clause);
      if (!lowered.ok) return lowered;
      if (lowered.value.kind !== 'mana') return failure(clause);
      cost = [lowered.value];
    }
    return eachObject(clause, ctx, (selected) => ({
      kind: 'gainFlashbackToTarget',
      objects: selected,
      ...(cost === undefined ? {} : { cost }),
      duration: 'untilEndOfTurn',
    }));
  },
};

/**
 * "Target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other
 * cards from your graveyard." (Desdemona, Freedom's Edge; CR 702.138a, 611.2a): the engine's `gainEscapeFromManaCost` on the target card.
 */
const GAIN_ESCAPE_FROM_MANA_COST: Lowering<IrClause, Effects> = {
  head: 'gainEscapeFromManaCost',
  id: 'lower.gain-escape-from-mana-cost',
  needs: ['effect:gainEscapeFromManaCost', 'selector:target', 'duration:untilEndOfTurn'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const exile = arg(clause, 'exile');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    if (exile?.kind !== 'number') return failure(clause);
    return eachObject(clause, ctx, (selected) => ({
      kind: 'gainEscapeFromManaCost',
      objects: selected,
      exile: exile.value,
      duration: 'untilEndOfTurn',
    }));
  },
};

/**
 * "Each artifact creature card in your graveyard gains unearth {3} until end of turn." (Ghost Ark; CR 702.84a, 611.2a, 611.2c): the engine's `gainUnearth`, the cards fixed as the effect
 * resolves. The cost is a generic mana amount.
 */
const GAIN_UNEARTH: Lowering<IrClause, Effects> = {
  head: 'gainUnearth',
  id: 'lower.gain-unearth',
  needs: ['effect:gainUnearth', 'duration:untilEndOfTurn'],
  lower(clause) {
    const cards = operand(clause, 'cards');
    const cost = arg(clause, 'cost');
    if (cards?.kind !== 'noun' || cost?.kind !== 'number') return failure(clause);
    const what = cardsOf(cards);
    if (!what.ok) return what;
    return {
      ok: true,
      value: [
        {
          kind: 'gainUnearth',
          what: what.value,
          cost: [{ kind: 'mana', symbols: [String(cost.value)] }],
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const JESKAI_FLASHBACK_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  GAIN_FLASHBACK_FROM_MANA_COST,
  GAIN_JUMP_START,
  GAIN_UNEARTH,
  GAIN_FLASHBACK_TO_TARGET,
  GAIN_ESCAPE_FROM_MANA_COST,
];
