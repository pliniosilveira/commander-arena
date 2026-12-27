/**
 * Lowering of the Jubilant Skybonder group (First Flight deck, D-149): "Spells your opponents cast that target ~ cost {2} more to cast." (CR 601.2f, 601.2c, 604.2) as the engine's
 * `costIncrease` static ability, on a permanent or (CR 613.1f, 604.1) given by a group's quoted static ability: `~` in the quotation is the permanent that has it.
 */
import type { Ability, StaticEffect } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrAbility, IrNoun, IrQuotedAbility, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerFailure, LowerResult } from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };
type Static = Extract<IrAbility, { kind: 'static' }>;
type Increase = Extract<StaticEffect, { kind: 'costIncrease' }>;
type IncreaseAbility = Extract<Ability, { kind: 'static' }> & { readonly static: Increase };

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** Whether the effect is the tax of a spell that targets the permanent with the ability. */
export function isCostIncrease(
  effect: IrStaticEffect,
): effect is Extract<IrStaticEffect, { kind: 'costIncrease' }> {
  return effect.kind === 'costIncrease';
}

/** The engine ability of one read statement: the spells the subject names, the generic mana more. */
function increaseOf(ability: Static): LowerResult<IncreaseAbility> {
  const { subject, effects } = ability.statement;
  const [effect, ...more] = effects;
  if (
    effect === undefined ||
    !isCostIncrease(effect) ||
    more.length > 0 ||
    ability.statement.condition !== undefined ||
    ability.statement.also !== undefined ||
    ability.statement.functionsIn !== undefined ||
    subject.det !== 'each'
  ) {
    return failure(ability);
  }
  const missing = missingFeatures(['ability:static', 'static:costIncrease']);
  if (missing.length > 0) return failure(ability, missing);
  const filter = lowerFilter(subject as IrNoun);
  if (!filter.ok) return filter;
  return {
    ok: true,
    value: {
      kind: 'static',
      static: {
        kind: 'costIncrease',
        // CR 601.2a, 601.2f: the zone the spell is cast from, read as its cost is determined.
        spells:
          effect.fromGraveyardOrExile === true
            ? { ...filter.value, anyOf: [{ castFromGraveyard: true }, { castFromExile: true }] }
            : filter.value,
        amount: effect.amount,
        ...(effect.life === true ? { life: true as const } : {}),
        ...(effect.exceptOnCastersTurn === true ? { exceptOnCastersTurn: true as const } : {}),
      },
    },
    rule: ability.rule,
  };
}

/** "Spells your opponents cast that target ~ cost {2} more to cast." as an ability of a card. */
export function lowerCostIncrease(ability: Static): LowerResult<readonly Ability[]> {
  const lowered = increaseOf(ability);
  return lowered.ok ? { ok: true, value: [lowered.value], rule: lowered.rule } : lowered;
}

/**
 * The quoted static ability a group of permanents has: the cost increase the nested reading found, bound and lowered as the ability of a card is. The engine gives it to each permanent
 * the group names, which has it as its own, so a card that names itself inside the quotation (where `~` could be the card) is not read.
 */
export function lowerGrantedCostIncrease(
  quoted: IrQuotedAbility,
  at: At,
): LowerResult<IncreaseAbility> {
  const inner = quoted.ability;
  if (inner.kind !== 'static') return failure(at);
  const bound = bind(inner, {});
  if (!bound.ok || bound.ability.kind !== 'static') return failure(at);
  const lowered = increaseOf(bound.ability);
  return lowered.ok ? lowered : failure(at, lowered.needs);
}

/**
 * "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities." (Tithe Taker; CR 601.2f,
 * 602.2b, 605.1a): the engine's `costIncrease` of the spells the opponents of the controller cast and `abilityCostIncrease` of every activated ability (a mana ability is no activated
 * ability of the engine's), each only during the turn of the controller.
 */
export function lowerDuringYourTurnTax(
  ability: Static,
  amount: number,
): LowerResult<readonly Ability[]> {
  const { subject, effects } = ability.statement;
  if (
    effects.length !== 1 ||
    ability.statement.condition !== undefined ||
    ability.statement.also !== undefined ||
    ability.statement.functionsIn !== undefined ||
    subject.det !== 'each' ||
    subject.filter.controller !== 'opponent'
  ) {
    return failure(ability);
  }
  const missing = missingFeatures([
    'ability:static',
    'static:costIncrease',
    'static:abilityCostIncrease',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'costIncrease',
          spells: { controller: 'opponent' },
          amount,
          duringYourTurn: true,
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'abilityCostIncrease',
          activators: 'opponents',
          amount,
          duringYourTurn: true,
        },
      },
    ],
    rule: ability.rule,
  };
}

/** Whether the effect is the tax of the activated abilities that target a kind of permanent. */
export function isAbilityCostIncrease(
  effect: IrStaticEffect,
): effect is Extract<IrStaticEffect, { kind: 'abilityCostIncrease' }> {
  return effect.kind === 'abilityCostIncrease';
}

/**
 * "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." (Kopala, Warden of Waves; CR 601.2f, 602.2b) as the engine's `abilityCostIncrease`: the
 * opponents of the controller activate, the permanent they target is the kind the filter names, as the controller of the permanent with the ability has it.
 */
export function lowerAbilityCostIncrease(ability: Static): LowerResult<readonly Ability[]> {
  const { subject, effects } = ability.statement;
  const [effect, ...more] = effects;
  if (
    effect === undefined ||
    !isAbilityCostIncrease(effect) ||
    more.length > 0 ||
    ability.statement.condition !== undefined ||
    ability.statement.also !== undefined ||
    ability.statement.functionsIn !== undefined ||
    subject.det !== 'each' ||
    subject.filter.controller !== 'opponent'
  ) {
    return failure(ability);
  }
  const missing = missingFeatures(['ability:static', 'static:abilityCostIncrease']);
  if (missing.length > 0) return failure(ability, missing);
  const aimed: IrNoun = { ...subject, det: 'a', plural: false, filter: effect.targeting };
  const targeting = lowerFilter(aimed);
  if (!targeting.ok) return targeting;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'abilityCostIncrease',
          activators: 'opponents',
          targeting: targeting.value,
          amount: effect.amount,
        },
      },
    ],
    rule: ability.rule,
  };
}
