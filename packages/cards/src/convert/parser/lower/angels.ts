/**
 * Lowerings of stage P33 (D-149, D-150): the instruction "proliferate" and the static abilities of the Angels slice that are not a layer
 * or a play rule: the protections of a player ("You have hexproof.", "You can't lose the game and your opponents can't win the game."),
 * damage prevented to the permanent itself, a card that can't be cast early, and the permanents that enter with counters. Each declares
 * the engine features it needs and is gated before anything is built, like every lowering.
 */
import type {
  Ability,
  Amount,
  Condition,
  CountAmount,
  ManaSpentAmount,
  ObjectFilter,
  TokenSpec,
} from '@commander-arena/engine';
import type { IrAbility, IrClause, IrCondition, IrStaticEffect } from '../ir/types';
import { lowerAmount } from './amounts';
import { withoutZone } from './attachments';
import { amountArg, arg, type Effects } from './clauses';
import { lowerCondition } from './conditions';
import { type FeatureRef, missingFeatures } from './features';
import { lateLowerers } from './late';
import { lowerFilter } from './nouns';
import {
  type LowerContext,
  type LowerFailure,
  type Lowering,
  type LowerResult,
  newContext,
} from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type At = { readonly span: { start: number; end: number }; readonly rule: string };

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** `proliferate` (CR 701.34): choose any number of permanents and players with counters, and give each another counter of each kind. */
const PROLIFERATE: Lowering<IrClause, Effects> = {
  head: 'proliferate',
  id: 'lower.proliferate',
  needs: ['effect:proliferate'],
  lower(clause, ctx) {
    // "Proliferate X times" (CR 701.34a): the same action, done that many times in a row.
    if (arg(clause, 'times') === undefined) {
      return { ok: true, value: [{ kind: 'proliferate' }], rule: clause.rule };
    }
    const times = amountArg(clause, 'times', ctx);
    if (!times.ok) return times;
    return {
      ok: true,
      value: [{ kind: 'proliferate', times: times.value }],
      rule: clause.rule,
    };
  },
};

export const ANGEL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [PROLIFERATE];

/** The static effects this file lowers. */
export type AngelStaticEffect = Extract<
  IrStaticEffect,
  {
    kind:
      | 'playerHexproof'
      | 'playerShroud'
      | 'cantLoseGame'
      | 'opponentsCantWin'
      | 'cantWinGame'
      | 'opponentsCantLose'
      | 'opponentsMustAttack'
      | 'opponentsSkipExtraTurns'
      | 'playersSkipExtraTurns'
      | 'skipsDrawStep'
      | 'radiationGainsLife'
      | 'cantGainLife'
      | 'damageCantBePrevented'
      | 'everythingIsColorless'
      | 'noCreatureEntryFromGraveyardOrLibrary'
      | 'noCastFromGraveyardOrLibrary'
      | 'damageAsThoughWither'
      | 'creaturesEnteringDontTrigger'
      | 'permanentsEnteringDontTriggerOpponents'
      | 'damageNoLifeLoss'
      | 'roomAbilitiesTriggerAgain'
      | 'cantActivateChosenName'
      | 'cantActivateLoyaltyAbilities'
      | 'loyaltyCostIncrease'
      | 'zeroLoyaltyKept'
      | 'instantSpeedLoyalty'
      | 'instantSpeedEquip'
      | 'firstEquipCostReplacement'
      | 'opponentSearchTopOnly'
      | 'cantSearchLibraries'
      | 'controlOpponentsSearching'
      | 'opponentSearchExiles'
      | 'preventDamageToThis'
      | 'preventDamageAround'
      | 'drawLimit'
      | 'combatCreatureLimit'
      | 'cantCastThis'
      | 'othersEnterWithCounters';
  }
>;

export function isAngelStatic(effect: IrStaticEffect): effect is AngelStaticEffect {
  return (
    effect.kind === 'playerHexproof' ||
    effect.kind === 'playerShroud' ||
    effect.kind === 'cantLoseGame' ||
    effect.kind === 'opponentsCantWin' ||
    effect.kind === 'cantWinGame' ||
    effect.kind === 'opponentsCantLose' ||
    effect.kind === 'opponentsMustAttack' ||
    effect.kind === 'opponentsSkipExtraTurns' ||
    effect.kind === 'playersSkipExtraTurns' ||
    effect.kind === 'skipsDrawStep' ||
    effect.kind === 'radiationGainsLife' ||
    effect.kind === 'cantGainLife' ||
    effect.kind === 'damageCantBePrevented' ||
    effect.kind === 'everythingIsColorless' ||
    effect.kind === 'noCreatureEntryFromGraveyardOrLibrary' ||
    effect.kind === 'noCastFromGraveyardOrLibrary' ||
    effect.kind === 'damageAsThoughWither' ||
    effect.kind === 'creaturesEnteringDontTrigger' ||
    effect.kind === 'permanentsEnteringDontTriggerOpponents' ||
    effect.kind === 'damageNoLifeLoss' ||
    effect.kind === 'roomAbilitiesTriggerAgain' ||
    effect.kind === 'cantActivateChosenName' ||
    effect.kind === 'cantActivateLoyaltyAbilities' ||
    effect.kind === 'loyaltyCostIncrease' ||
    effect.kind === 'zeroLoyaltyKept' ||
    effect.kind === 'instantSpeedLoyalty' ||
    effect.kind === 'instantSpeedEquip' ||
    effect.kind === 'firstEquipCostReplacement' ||
    effect.kind === 'opponentSearchTopOnly' ||
    effect.kind === 'cantSearchLibraries' ||
    effect.kind === 'controlOpponentsSearching' ||
    effect.kind === 'opponentSearchExiles' ||
    effect.kind === 'preventDamageToThis' ||
    effect.kind === 'preventDamageAround' ||
    effect.kind === 'drawLimit' ||
    effect.kind === 'combatCreatureLimit' ||
    effect.kind === 'cantCastThis' ||
    effect.kind === 'othersEnterWithCounters'
  );
}

/**
 * "Each other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control." (stage P33, D-150, CR 614.1c,
 * 614.12): the engine's `othersEnterWithCounters`, a replacement effect of the permanent. The permanents are the subject's filter as they
 * would be on the battlefield (no zone; "other" leaves this permanent out); the count is a number or a count of permanents.
 */
function lowerOthersEnter(
  ability: Static,
  effect: Extract<AngelStaticEffect, { kind: 'othersEnterWithCounters' }>,
  _ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const subject = ability.statement.subject;
  const blocked = missingFeatures(['ability:replacement', 'replacement:othersEnterWithCounters']);
  if (blocked.length > 0) return failure(ability, blocked);
  if (subject.det !== 'each') return failure(ability);
  const what = lowerFilter({ ...subject, filter: withoutZone(subject.filter) });
  if (!what.ok) return what;
  let count:
    | number
    | CountAmount
    | ManaSpentAmount
    | Extract<Amount, { kind: 'enteredThisTurn' | 'diedThisTurn' }>
    | { readonly kind: 'toughnessOf'; readonly of: { readonly kind: 'this' } }
    | { readonly kind: 'powerOf'; readonly of: { readonly kind: 'this' } }
    | {
        readonly kind: 'countersOn';
        readonly of: { readonly kind: 'this' };
        readonly counter?: string;
      };
  if (effect.count.kind === 'number') {
    count = effect.count.value;
  } else if (effect.count.kind === 'manaSpent') {
    // "for each mana from an artifact source spent to cast it" (stage P39, D-184, CR 601.2h): the mana spent to cast the permanent that enters.
    const spentFeature = missingFeatures(['amount:manaSpent']);
    if (spentFeature.length > 0) return failure(ability, spentFeature);
    count = {
      kind: 'manaSpent',
      ...(effect.count.fromType === undefined ? {} : { fromType: effect.count.fromType }),
    };
  } else if (effect.count.kind === 'toughnessOf') {
    // "equal to ~'s toughness" (Arwen, CR 614.12, 208.1): the toughness of the permanent with the ability as the other one enters.
    const counted = lowerAmount(effect.count, newContext('ability', []), ability.rule);
    if (!counted.ok) return counted;
    if (
      typeof counted.value !== 'object' ||
      counted.value.kind !== 'toughnessOf' ||
      counted.value.of.kind !== 'this'
    ) {
      return failure(ability);
    }
    count = { kind: 'toughnessOf', of: { kind: 'this' } };
  } else if (effect.count.kind === 'powerOf') {
    // "equal to ~'s power" (Master Biomancer, CR 614.12, 208.1): the power of the permanent with the ability as the other one enters.
    const counted = lowerAmount(effect.count, newContext('ability', []), ability.rule);
    if (!counted.ok) return counted;
    if (
      typeof counted.value !== 'object' ||
      counted.value.kind !== 'powerOf' ||
      counted.value.of.kind !== 'this'
    ) {
      return failure(ability);
    }
    count = { kind: 'powerOf', of: { kind: 'this' } };
  } else if (effect.count.kind === 'countersOn') {
    // "where X is the number of +1/+1 counters on ~" (Bloodspore Thrinax, CR 614.12, 122.1): the counters of the permanent with the ability as the other one enters.
    const counted = lowerAmount(effect.count, newContext('ability', []), ability.rule);
    if (!counted.ok) return counted;
    if (
      typeof counted.value !== 'object' ||
      counted.value.kind !== 'countersOn' ||
      counted.value.of.kind !== 'this' ||
      counted.value.kinds === true
    ) {
      return failure(ability);
    }
    count = {
      kind: 'countersOn',
      of: { kind: 'this' },
      ...(counted.value.counter === undefined ? {} : { counter: counted.value.counter }),
    };
  } else {
    // "for each Angel you already control": counted for the controller of the permanent, without the one that enters.
    const counted = lowerAmount(effect.count, newContext('ability', []), ability.rule);
    if (!counted.ok) return counted;
    if (
      typeof counted.value !== 'object' ||
      (counted.value.kind !== 'countOf' &&
        counted.value.kind !== 'enteredThisTurn' &&
        counted.value.kind !== 'diedThisTurn')
    ) {
      return failure(ability);
    }
    count = counted.value;
  }
  return {
    ok: true,
    value: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'othersEnterWithCounters',
          what: what.value,
          counter: effect.counter,
          count,
          ...(effect.addSubtype === undefined ? {} : { addSubtypes: [effect.addSubtype] }),
        },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "As long as you have a full party, prevent all damage that would be dealt to equipped creature." (CR 615.1, 611.3a): the engine's `preventDamageToThis` of the attached
 * permanent, with the condition read for the controller of the Equipment or Aura as the damage would be dealt.
 */
function lowerConditionalPrevention(
  ability: Static,
  effect: Extract<AngelStaticEffect, { kind: 'preventDamageToThis' }>,
  condition: IrCondition,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { subject } = ability.statement;
  // Sanwell, Avenger Ace: "As long as an artifact creature you control is attacking, prevent all damage that would be dealt to ~.": the permanent itself.
  const self = subject.det === 'self';
  if (subject.det !== 'enchanted' && subject.det !== 'equipped' && !self) return failure(ability);
  if (effect.removeCounter !== undefined) return failure(ability);
  const blocked = missingFeatures([
    'ability:static',
    'static:preventDamageToThis',
    'ability:staticCondition',
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  ctx.staticCondition = true;
  ctx.staticSubjectIsSelf = self;
  const lowered = lowerCondition(condition, true, ctx);
  ctx.staticCondition = false;
  if (!lowered.ok) return lowered;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'preventDamageToThis',
          subject: self ? { kind: 'this' } : { kind: 'attached' },
          scope: effect.scope,
        },
        condition: lowered.value,
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "As long as ~ is tapped, no more than one creature can attack you each combat." (Mirri, Weatherlight Duelist; CR 508.1c, 604.2): the engine's `combatCreatureLimit` with the condition it
 * reads as attackers are declared. Only the conditions `staticConditionHolds` reads there that a printed limit uses: a state of this permanent.
 */
function lowerConditionalCombatLimit(
  ability: Static,
  effect: Extract<IrStaticEffect, { kind: 'combatCreatureLimit' }>,
  condition: IrCondition,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  if (ability.statement.subject.det !== 'self') return failure(ability);
  const blocked = missingFeatures([
    'ability:static',
    'ability:staticCondition',
    'static:combatCreatureLimit',
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const lowered = lowerCondition(condition, true, ctx);
  if (!lowered.ok) return lowered;
  if (lowered.value.kind !== 'thisMatches') return failure(ability);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'combatCreatureLimit',
          what: effect.what,
          max: effect.max,
          ...(effect.against === undefined ? {} : { against: effect.against }),
        },
        condition: lowered.value,
      },
    ],
    rule: ability.rule,
  };
}

/** One static ability of this slice, or the failure that says what the engine lacks. */
export function lowerAngelStatic(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const { subject, effects } = statement;
  const [first] = effects;
  if (first === undefined || statement.also !== undefined) return failure(ability);
  // CR 615.1, 611.3a (Multiclass Baldric): "As long as you have a full party, prevent all damage that would be dealt to equipped creature." is the one statement here that holds
  // while a condition does; the engine reads the condition where the damage would be dealt.
  if (statement.condition !== undefined) {
    if (first.kind === 'damageNoLifeLoss' && effects.length === 1) {
      // CR 120.3a, 611.3a (Archon of Coronation): "As long as you're the monarch, damage doesn't cause you to lose life."; the engine reads the condition as the damage is dealt.
      if (subject.det !== 'you') return failure(ability);
      const blocked = missingFeatures([
        'ability:static',
        'ability:staticCondition',
        'static:damageNoLifeLoss',
      ]);
      if (blocked.length > 0) return failure(ability, blocked);
      const lowered = lowerCondition(statement.condition, true, ctx);
      if (!lowered.ok) return lowered;
      return {
        ok: true,
        value: [{ kind: 'static', static: { kind: 'damageNoLifeLoss' }, condition: lowered.value }],
        rule: ability.rule,
      };
    }
    // Thunderstaff (CR 611.3a, 615.1): "As long as ~ is untapped, if a creature would deal combat damage to you, prevent 1 of that damage.": the same statement with no condition, and
    // the condition the engine reads where the damage would be dealt.
    if (first.kind === 'preventDamageAround' && effects.length === 1) {
      const blocked = missingFeatures(['ability:staticCondition']);
      if (blocked.length > 0) return failure(ability, blocked);
      const { condition, ...rest } = statement;
      const lowered = lowerAngelStatic({ ...ability, statement: rest }, ctx);
      if (!lowered.ok) return lowered;
      ctx.staticCondition = true;
      ctx.staticSubjectIsSelf = true;
      const held = lowerCondition(condition, true, ctx);
      ctx.staticCondition = false;
      if (!held.ok) return held;
      return {
        ...lowered,
        value: lowered.value.map((a) =>
          a.kind === 'static' ? { ...a, condition: held.value } : a,
        ),
      };
    }
    if (first.kind === 'combatCreatureLimit' && effects.length === 1) {
      return lowerConditionalCombatLimit(ability, first, statement.condition, ctx);
    }
    return first.kind === 'preventDamageToThis' && effects.length === 1
      ? lowerConditionalPrevention(ability, first, statement.condition, ctx)
      : failure(ability);
  }
  if (first.kind === 'othersEnterWithCounters') {
    return effects.length === 1 ? lowerOthersEnter(ability, first, ctx) : failure(ability);
  }
  const abilities: Ability[] = [];
  for (const effect of effects) {
    switch (effect.kind) {
      case 'playerHexproof':
      case 'playerShroud':
      case 'cantLoseGame':
      case 'opponentsSkipExtraTurns':
      case 'playersSkipExtraTurns':
      case 'skipsDrawStep':
      case 'radiationGainsLife':
      case 'damageNoLifeLoss':
      case 'opponentsMustAttack':
      case 'cantWinGame':
      case 'opponentsCantLose':
      case 'opponentsCantWin': {
        // The controller of the permanent is the player: "You" is the subject, and "your opponents" are said of them.
        if (subject.det !== 'you') return failure(ability);
        const blocked = missingFeatures(['ability:static', `static:${effect.kind}`]);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({ kind: 'static', static: { kind: effect.kind } });
        break;
      }
      case 'cantGainLife': {
        // CR 119.7 (D-363): "Your opponents can't gain life": the controller of the permanent is "you", and the opponents are said of them.
        // "Players can't gain life": every player, said of no one in particular.
        const players = effect.who === 'players';
        if (subject.det !== (players ? 'eachPlayer' : 'you')) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:cantGainLife']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({ kind: 'static', static: { kind: 'cantGainLife', who: effect.who } });
        break;
      }
      case 'opponentSearchTopOnly': {
        // CR 701.23, 614.1a: a rule of the game about the opponents of the controller; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:opponentSearchTopOnly']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'opponentSearchTopOnly', count: effect.count },
        });
        break;
      }
      case 'cantSearchLibraries': {
        // CR 701.23, 116.2d: a rule of the game about every player, or about the opponents of the controller; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:cantSearchLibraries']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'cantSearchLibraries',
            ...(effect.opponents === true ? { opponents: true as const } : {}),
            ...(effect.ownEffects === true ? { ownEffects: true as const } : {}),
            ...(effect.ignore === undefined
              ? {}
              : { ignore: [{ kind: 'mana', symbols: effect.ignore }] }),
          },
        });
        break;
      }
      case 'damageCantBePrevented':
      case 'everythingIsColorless':
      case 'noCreatureEntryFromGraveyardOrLibrary':
      case 'noCastFromGraveyardOrLibrary':
      case 'damageAsThoughWither':
      case 'controlOpponentsSearching':
      case 'opponentSearchExiles':
      case 'roomAbilitiesTriggerAgain':
      case 'cantActivateLoyaltyAbilities':
      case 'cantActivateChosenName': {
        // CR 615.12, 702.80a: a rule of the game, whoever controls the permanent; the line is its own statement. CR 603.2d (Hama Pashar): about the dungeon of the controller.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', `static:${effect.kind}`]);
        if (blocked.length > 0) return failure(ability, blocked);
        const combatOnly = effect.kind === 'damageCantBePrevented' && effect.combatOnly === true;
        abilities.push({
          kind: 'static',
          static:
            effect.kind === 'damageCantBePrevented' && combatOnly
              ? {
                  kind: effect.kind,
                  combatOnly: true,
                  // CR 109.2, 615.12: "creatures you control" are permanents.
                  ...(effect.ofYourCreatures === true
                    ? {
                        sources: {
                          types: ['creature'] as const,
                          controller: 'you' as const,
                          zone: 'battlefield' as const,
                        },
                      }
                    : {}),
                }
              : { kind: effect.kind },
        });
        break;
      }
      case 'creaturesEnteringDontTrigger': {
        // CR 603.6a (Hushwing Gryff): a rule of the game, whoever controls the permanent; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:entersDontTrigger']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'entersDontTrigger', filter: { types: ['creature'] } },
        });
        break;
      }
      case 'permanentsEnteringDontTriggerOpponents': {
        // CR 603.6a (Elesh Norn, Mother of Machines): the abilities of the opponents' permanents, whatever permanent enters; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:entersDontTrigger']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'entersDontTrigger', filter: {}, abilitiesOfOpponents: true },
        });
        break;
      }
      case 'loyaltyCostIncrease': {
        // CR 606.4, 606.5 (Carth the Lion): a rule of the loyalty abilities the controller activates; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:loyaltyCostIncrease']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'loyaltyCostIncrease', amount: effect.amount },
        });
        break;
      }
      case 'zeroLoyaltyKept': {
        // CR 704.5i (Sanctum Lurker): the planeswalkers the controller of the permanent controls; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:zeroLoyaltyKept']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'zeroLoyaltyKept',
            planeswalkers: { types: ['planeswalker'], controller: 'you' },
          },
        });
        break;
      }
      case 'instantSpeedLoyalty': {
        // CR 606.3, 114.4 (Teferi, Temporal Archmage's emblem): the planeswalkers the controller of the object controls; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:instantSpeedLoyalty']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'instantSpeedLoyalty',
            planeswalkers: {
              types: ['planeswalker'],
              ...(effect.self === true ? { isSource: true as const } : {}),
              ...(effect.subtype === undefined ? {} : { subtypes: [effect.subtype] }),
              controller: 'you',
            },
          },
        });
        break;
      }
      case 'instantSpeedEquip': {
        // CR 702.6a, 602.5d (Leonin Shikari): a permission of the controller of the object; the line is its own statement.
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:instantSpeedEquip']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'instantSpeedEquip' },
          ...(effect.yourTurn === true ? { condition: { kind: 'yourTurn' as const } } : {}),
        });
        break;
      }
      case 'firstEquipCostReplacement': {
        if (effects.length !== 1) return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:firstEquipCostReplacement']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'firstEquipCostReplacement',
            cost: ['0'],
            ...(effect.everyTurn === true ? { everyTurn: true as const } : {}),
          },
        });
        break;
      }
      case 'preventDamageToThis': {
        const attached = subject.det === 'enchanted' || subject.det === 'equipped';
        if (subject.det !== 'self' && !attached) return failure(ability);
        // "Prevent all damage that would be dealt to enchanted creature": the permanent the Aura or Equipment is attached to, no counter removed (CR 303.4, 301.5).
        if (effect.countersPrevented !== undefined && effects.length !== 1) return failure(ability);
        if (effect.giveControlToOpponent !== undefined && (attached || effects.length !== 1)) {
          return failure(ability);
        }
        // Sandskin, Gaseous Form (CR 615.1): "dealt to and dealt by enchanted creature" is this effect and the `dealtByAttached` one, and nothing else.
        const withDealtBy =
          effects.length === 2 &&
          effects.some((e) => e.kind === 'preventDamageAround' && e.events === 'dealtByAttached');
        if (
          attached &&
          ((effects.length !== 1 && !withDealtBy) || effect.removeCounter !== undefined)
        ) {
          return failure(ability);
        }
        const blocked = missingFeatures(['ability:static', 'static:preventDamageToThis']);
        if (blocked.length > 0) return failure(ability, blocked);
        // CR 609.7 (Champion Lancer): "by creatures": the filter the source of each damage event is read against (as the damage would be dealt, so no zone).
        let sources: ObjectFilter | undefined;
        if (effect.sources !== undefined) {
          if (attached || effects.length !== 1) return failure(ability);
          const lowered = lowerFilter({
            kind: 'noun',
            det: 'a',
            filter: withoutZone(effect.sources),
            upTo: false,
            plural: false,
            other: false,
            span: ability.span,
            rule: ability.rule,
          });
          if (!lowered.ok) return lowered;
          sources = lowered.value;
        }
        abilities.push({
          kind: 'static',
          static: {
            kind: 'preventDamageToThis',
            subject: attached ? { kind: 'attached' } : { kind: 'this' },
            scope: effect.scope,
            ...(effect.removeCounter === undefined ? {} : { removeCounter: effect.removeCounter }),
            ...(effect.removeThatMany === undefined ? {} : { removeThatMany: true as const }),
            ...(effect.giveEachPlayerPerRemoved === undefined
              ? {}
              : { giveEachPlayerPerRemoved: effect.giveEachPlayerPerRemoved }),
            ...(effect.countersPrevented === undefined
              ? {}
              : { countersPrevented: effect.countersPrevented }),
            ...(effect.giveControlToOpponent === true
              ? { giveControlToOpponent: true as const }
              : {}),
            ...(sources === undefined ? {} : { sources }),
          },
          // Bloatfly Swarm: "while it has a +1/+1 counter on it", read where the damage would be dealt (the condition of the ability).
          ...(effect.whileHasCounter === true && effect.removeCounter !== undefined
            ? {
                condition: {
                  kind: 'thisMatches' as const,
                  filter: { hasCounter: effect.removeCounter },
                },
              }
            : {}),
        });
        break;
      }
      case 'combatCreatureLimit': {
        if (subject.det !== 'self') return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:combatCreatureLimit']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'combatCreatureLimit',
            what: effect.what,
            max: effect.max,
            ...(effect.against === undefined ? {} : { against: effect.against }),
          },
        });
        break;
      }
      case 'drawLimit': {
        if (subject.det !== 'self') return failure(ability);
        const blocked = missingFeatures(['ability:static', 'static:drawLimit']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: { kind: 'drawLimit', who: effect.who, max: effect.max },
        });
        break;
      }
      case 'preventDamageAround': {
        // Temporal Isolation (CR 615.1, 303.4): "dealt by enchanted creature" is said of the attached permanent, and only that event is.
        const attached = subject.det === 'enchanted' || subject.det === 'equipped';
        if (
          attached !== (effect.events === 'dealtByAttached') ||
          (!attached && subject.det !== 'self')
        ) {
          return failure(ability);
        }
        const blocked = missingFeatures(['ability:static', 'static:preventDamageAround']);
        if (blocked.length > 0) return failure(ability, blocked);
        // CR 109.4 (Temple Altisaur): "another Dinosaur you control": the filter of the other permanent, which the engine reads on the battlefield for the controller.
        let recipients: ObjectFilter | undefined;
        if (effect.recipients !== undefined) {
          const lowered = lowerFilter({
            kind: 'noun',
            det: 'a',
            filter: effect.recipients,
            upTo: false,
            plural: false,
            other: false,
            span: ability.span,
            rule: ability.rule,
          });
          if (!lowered.ok) return lowered;
          recipients = lowered.value;
        }
        if (
          (effect.events === 'dealtToYourOther' || effect.events === 'dealtToYour') !==
          (recipients !== undefined)
        ) {
          return failure(ability);
        }
        // Heart-Shaped Herb: "a source an opponent controls": the filter the source of each damage event is read against (as the damage would be dealt, so no zone).
        let sources: ObjectFilter | undefined;
        if (effect.sources !== undefined) {
          const lowered = lowerFilter({
            kind: 'noun',
            det: 'a',
            filter: effect.sources,
            upTo: false,
            plural: false,
            other: false,
            span: ability.span,
            rule: ability.rule,
          });
          if (!lowered.ok) return lowered;
          sources = lowered.value;
        }
        // Hostility (CR 615.5): the token made for each 1 damage prevented.
        let perPrevented: Extract<TokenSpec, { kind: 'preset' | 'custom' }> | undefined;
        if (effect.perPrevented !== undefined) {
          const absent = missingFeatures(['selector:tokensPerPrevented']);
          if (absent.length > 0) return failure(ability, absent);
          const late = lateLowerers();
          if (late === null) return failure(ability);
          const made = late.preventedToken(
            {
              kind: 'clause',
              verb: 'createToken',
              args: { token: effect.perPrevented },
              optional: false,
              span: ability.span,
              rule: ability.rule,
            },
            ctx,
          );
          if (!made.ok) return made;
          perPrevented = made.value;
        }
        abilities.push({
          kind: 'static',
          static: {
            kind: 'preventDamageAround',
            scope: effect.scope,
            events: effect.events,
            ...(recipients === undefined ? {} : { recipients }),
            ...(effect.shuffleRecipient === true ? { shuffleRecipient: true as const } : {}),
            ...(effect.millOpponents === true ? { millOpponents: true as const } : {}),
            ...(effect.keep === undefined ? {} : { keep: effect.keep }),
            ...(effect.prevent === undefined ? {} : { prevent: effect.prevent }),
            ...(sources === undefined ? {} : { sources }),
            ...(effect.half === true ? { half: true as const } : {}),
            ...(effect.countersPrevented === undefined
              ? {}
              : { countersPrevented: effect.countersPrevented }),
            ...(perPrevented === undefined ? {} : { perPrevented: { token: perPrevented } }),
          },
        });
        break;
      }
      case 'cantCastThis': {
        // CR 101.2, 500.1: the card can't be cast during the first N turns of the player who would cast it.
        if (subject.det !== 'self' || effects.length !== 1) return failure(ability);
        // Twice Upon a Time (CR 601.3): the condition of "only if"; `cantCastThis` while it does not hold.
        if (effect.onlyIf !== undefined) {
          if (effect.turns !== undefined || effect.onlyDuring !== undefined)
            return failure(ability);
          const blockedIf = missingFeatures([
            'ability:static',
            'static:cantCastThis',
            'ability:staticCondition',
            'condition:not',
          ]);
          if (blockedIf.length > 0) return failure(ability, blockedIf);
          const held = lowerCondition(effect.onlyIf, true, ctx);
          if (!held.ok) return held;
          abilities.push({
            kind: 'static',
            static: { kind: 'cantCastThis' },
            condition: { kind: 'not', term: held.value },
          });
          break;
        }
        const ways = [effect.turns, effect.unlessOpponentLostLife, effect.onlyDuring].filter(
          (w) => w !== undefined,
        );
        if (ways.length !== 1) return failure(ability);
        const blocked = missingFeatures([
          'ability:static',
          'static:cantCastThis',
          'ability:staticCondition',
          ...(effect.unlessOpponentLostLife === true
            ? (['condition:aPlayerLostLifeThisTurn', 'condition:not'] as const)
            : effect.onlyDuring !== undefined
              ? effect.onlyDuring.step === 'beforeBlockers'
                ? (['condition:beforeBlockers', 'condition:not'] as const)
                : effect.onlyDuring.step === 'beforeAttackers'
                  ? (['condition:beforeAttackers', 'condition:not'] as const)
                  : ([
                      'condition:duringStep',
                      'condition:yourTurn',
                      'condition:not',
                      ...(effect.onlyDuring.attacked === true
                        ? (['condition:youWereAttackedThisCombat', 'condition:and'] as const)
                        : []),
                      ...(effect.onlyDuring.step === 'combat' ||
                      effect.onlyDuring.step === 'combatBeforeBlockers'
                        ? (['condition:or'] as const)
                        : []),
                    ] as const)
              : (['condition:ownTurnNumber'] as const)),
        ]);
        if (blocked.length > 0) return failure(ability, blocked);
        const condition: Condition =
          effect.onlyDuring !== undefined
            ? castOnlyDuring(effect.onlyDuring)
            : effect.turns === undefined
              ? // CR 119.3, 102.2: "unless an opponent lost life this turn" is the negation of the condition "an opponent lost life this turn".
                {
                  kind: 'not',
                  term: { kind: 'aPlayerLostLifeThisTurn', atLeast: 1, opponent: true },
                }
              : { kind: 'ownTurnNumber', compare: { cmp: 'atMost', value: effect.turns } };
        abilities.push({ kind: 'static', static: { kind: 'cantCastThis' }, condition });
        break;
      }
      default:
        return failure(ability);
    }
  }
  return { ok: true, value: abilities, rule: ability.rule };
}

/**
 * "Cast ~ only during the declare blockers step on an opponent's turn." (Illusionist's Gambit; CR 101.2, 601.3, 102.2): the card can't be cast unless it is that step and, with
 * `opponentsTurn`, the active player is not the player who would cast it (every other player is an opponent in a free-for-all game, CR 102.2): `cantCastThis` while that is not so.
 */
function castOnlyDuring(only: {
  readonly step:
    | 'declareAttackers'
    | 'declareBlockers'
    | 'combat'
    | 'beforeBlockers'
    | 'beforeAttackers'
    | 'combatBeforeBlockers';
  readonly opponentsTurn?: true;
  readonly yourTurn?: true;
  readonly attacked?: true;
}): Condition {
  // "Only before combat or during combat before blockers are declared" (Berserker's Frenzy, CR 509.1): not while it is a step ahead of the declare blockers step.
  if (only.step === 'beforeBlockers') return { kind: 'not', term: { kind: 'beforeBlockers' } };
  // "Only before attackers are declared" (Master Warcraft, CR 508.1): not while it is the declare attackers step or later, or once a combat phase has been (the engine's `beforeAttackers`).
  if (only.step === 'beforeAttackers') return { kind: 'not', term: { kind: 'beforeAttackers' } };
  // "Only during combat before blockers are declared" (Panic, CR 506.1, 509.1): the beginning of combat step and the declare attackers step, not a main phase.
  if (only.step === 'combatBeforeBlockers') {
    return {
      kind: 'not',
      term: {
        kind: 'or',
        terms: (['beginningOfCombat', 'declareAttackers'] as const).map((step) => ({
          kind: 'duringStep',
          step,
        })),
      },
    };
  }
  // "Only during combat" (Take the Bait, CR 506.1): any step of the combat phase.
  const during: Condition =
    only.step === 'combat'
      ? {
          kind: 'or',
          terms: (
            [
              'beginningOfCombat',
              'declareAttackers',
              'declareBlockers',
              'firstStrikeDamage',
              'combatDamage',
              'endOfCombat',
            ] as const
          ).map((step) => ({ kind: 'duringStep', step })),
        }
      : { kind: 'duringStep', step: only.step };
  return {
    kind: 'not',
    term:
      only.yourTurn === true
        ? { kind: 'and', terms: [during, { kind: 'yourTurn' }] }
        : only.opponentsTurn === true
          ? { kind: 'and', terms: [during, { kind: 'not', term: { kind: 'yourTurn' } }] }
          : only.attacked === true
            ? // Heavy Fog (CR 508.6): the declare attackers step and a creature declared attacking the caster.
              { kind: 'and', terms: [during, { kind: 'youWereAttackedThisCombat' }] }
            : during,
  };
}

/** Features the lowerings of this file can name, for the dimension test. */
export const ANGEL_NEEDS: readonly FeatureRef[] = [
  'effect:proliferate',
  'static:playerHexproof',
  'static:playerShroud',
  'static:cantLoseGame',
  'static:opponentsCantWin',
  'static:cantWinGame',
  'static:opponentsCantLose',
  'static:opponentsMustAttack',
  'static:opponentsSkipExtraTurns',
  'static:playersSkipExtraTurns',
  'static:skipsDrawStep',
  'static:radiationGainsLife',
  'static:cantGainLife',
  'static:damageCantBePrevented',
  'static:everythingIsColorless',
  'static:noCreatureEntryFromGraveyardOrLibrary',
  'static:noCastFromGraveyardOrLibrary',
  'static:damageAsThoughWither',
  'static:entersDontTrigger',
  'static:damageNoLifeLoss',
  'static:roomAbilitiesTriggerAgain',
  'static:cantActivateChosenName',
  'static:cantActivateLoyaltyAbilities',
  'static:loyaltyCostIncrease',
  'static:zeroLoyaltyKept',
  'static:instantSpeedLoyalty',
  'static:instantSpeedEquip',
  'static:firstEquipCostReplacement',
  'static:opponentSearchTopOnly',
  'static:cantSearchLibraries',
  'static:controlOpponentsSearching',
  'static:opponentSearchExiles',
  'static:preventDamageToThis',
  'static:preventDamageAround',
  'static:drawLimit',
  'static:combatCreatureLimit',
  'static:cantCastThis',
  'condition:ownTurnNumber',
  'condition:duringStep',
  'condition:beforeBlockers',
  'condition:beforeAttackers',
  'condition:or',
  'condition:yourTurn',
  'replacement:othersEnterWithCounters',
  'replacement:lifeGainBonus',
  'replacement:lifeGainDouble',
  'replacement:lifeGainNone',
  'replacement:lifeGainToLoss',
  'replacement:energyGainDouble',
  'replacement:energyGainBonus',
  'replacement:millPlus',
  'replacement:rollDiceExtraIgnoreLowest',
  'replacement:planechaseReplacement',
  'replacement:copySpellExtra',
  'replacement:proliferateDouble',
  'replacement:coinFlipTwice',
  'replacement:manaDouble',
  'replacement:exploreAgain',
  'replacement:loseGameInstead',
  'static:blockTax',
  'castAlternative:tapPermanents',
  'manaProduction:chosenColor',
  'ability:manaSpendOnly',
];
