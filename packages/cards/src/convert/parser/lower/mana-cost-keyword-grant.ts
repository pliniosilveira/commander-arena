/**
 * Lowering of the permanents that give the cards of their controller's hand or graveyard a keyword whose cost is made from the card's mana cost (CR 702.94a, 702.138a, 118.9, 613.1f):
 * the static ability `grantKeywordFromManaCost`.
 */
import type { Ability, Condition, ObjectFilter } from '@commander-arena/engine';
import type { IrAbility, IrNoun, IrStaticEffect } from '../ir/types';
import { lowerCondition } from './conditions';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type Grant = Extract<IrStaticEffect, { kind: 'manaCostKeywordGrant' }>;

export function isManaCostKeywordGrantStatic(effect: IrStaticEffect): effect is Grant {
  return effect.kind === 'manaCostKeywordGrant';
}

const staticFailure = (node: Static, needs: readonly FeatureRef[] = []): LowerFailure => ({
  ok: false,
  needs,
  at: node.span,
  rule: node.rule,
});

/** The cards that get the keyword, by what they are (`lowerFilter` of the noun the rule built, with no zone and no controller, which the engine's node refuses). */
function cardsOf(noun: IrNoun): LowerResult<ObjectFilter> {
  const filter = lowerFilter(noun);
  if (!filter.ok) return filter;
  const { zone, controller, owner, ...rest } = filter.value;
  void zone;
  void controller;
  void owner;
  return { ok: true, value: rest, rule: noun.rule };
}

/** "Each enchantment card in your hand has miracle. Its miracle cost is ...": a statement about the cards of the controller, with the one condition of "During your turn". */
export function lowerManaCostKeywordGrantStatic(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    !isManaCostKeywordGrantStatic(effect) ||
    more.length > 0 ||
    statement.subject.det !== 'you' ||
    statement.also !== undefined ||
    statement.functionsIn !== undefined
  ) {
    return staticFailure(ability);
  }
  // CR 611.3a, 613.8 ("During your turn, nonland permanent cards in your graveyard have retrace."): the one condition read is the controller's own turn, which the engine looks at as
  // casting is decided and no layer changes.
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
    'static:grantKeywordFromManaCost',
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
        static: {
          kind: 'grantKeywordFromManaCost',
          what: what.value,
          grant:
            effect.keyword === 'miracle'
              ? {
                  kind: 'miracle',
                  reduce: effect.reduce,
                  ...(effect.cost === undefined ? {} : { cost: effect.cost }),
                }
              : effect.keyword === 'retrace'
                ? { kind: 'retrace' }
                : effect.keyword === 'madness'
                  ? { kind: 'madness' }
                  : { kind: 'escape', exile: effect.exile },
        },
        ...(condition === undefined ? {} : { condition }),
      },
    ],
    rule: ability.rule,
  };
}
