/**
 * The statements about what a spell costs (stage P13, D-095, D-101): "As an additional cost to cast
 * ~, sacrifice a creature." and "If you control a commander, you may cast ~ without paying its mana
 * cost." lower to the face's `additionalCosts` and `alternativeCosts` (CR 118.8, 118.9); they are
 * not abilities. The cost reduction is a static ability and is lowered with the others (statics.ts).
 *
 * A cost is lowered only when the engine pays it as an additional cost: one sacrifice of a kind of
 * permanent ("another", a count above one and "~" are refused), one discard of N cards, a payment of
 * life of one or more (or X, stage P16) and plain mana (an {X} in it is refused). A second sacrifice or discard in the same sentence, which
 * the engine's `validateCard` would refuse, is refused here with the line.
 */
import {
  type Ability,
  type AlternativeCost,
  type Condition,
  type Cost,
  type ObjectFilter,
  SUPPORTED_FEATURES,
} from '@commander-arena/engine';
import type { IrAbility, IrCondition, IrCost, IrKeyword } from '../ir/types';
import { withoutZone } from './attachments';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { FaceCosts, LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;
type At = { readonly span: { start: number; end: number }; readonly rule: string };

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** What a lowered line contributes to its face. */
export type SpellCostLowering = LowerResult<FaceCosts>;

const NONE: FaceCosts = { additionalCosts: [], alternativeCosts: [] };

/** One cost of an additional cost, or the failure that refuses it. */
function additional(cost: IrCost): LowerResult<Cost> {
  // "Sacrifice ~" is a cost of an ability, and "another" has no meaning for a spell that is not on
  // the battlefield yet: the engine's filter has nothing to leave out (CR 701.21a).
  if (cost.kind === 'sacrifice' && (cost.what.det !== 'a' || cost.what.other)) {
    return failure(cost);
  }
  // An {X} in an additional mana cost is not run (the engine's `checkAdditionalCosts`).
  if (cost.kind === 'mana' && cost.symbols.includes('X')) return failure(cost);
  return lowerCost(cost, { x: true, discardX: true, additional: true });
}

/**
 * "As an additional cost to cast ~, sacrifice an artifact or creature or pay {4}." (stage P38, D-182, CR 118.8, 601.2b): the caster pays one of two
 * ways, the engine's `additionalCostChoice`. Each way is one cost the engine pays as an additional cost (no {X} and no "pay X life", which the
 * engine does not combine with a choice), and the two are different kinds of cost.
 */
function lowerChoice(
  ability: Static,
  first: readonly IrCost[],
  others: readonly (readonly IrCost[])[],
): LowerResult<FaceCosts> {
  const options: Cost[][] = [];
  for (const way of [first, ...others]) {
    const lowered: Cost[] = [];
    for (const ir of way) {
      const cost = additional(ir);
      if (!cost.ok) return cost;
      lowered.push(cost.value);
    }
    options.push(lowered);
  }
  const [one, other] = options;
  if (one === undefined || other === undefined || options.length > 3) return failure(ability);
  const costs = options.flat();
  // CR 118.8: a count of permanents to sacrifice is the one sacrifice cost of a spell, not one way of a choice.
  if (costs.some((c) => c.kind === 'sacrifice' && c.count !== undefined)) return failure(ability);
  if (costs.some((c) => c.kind === 'payXLife' || c.kind === 'discardX')) return failure(ability);
  // CR 118.8: the engine pays an exile of graveyard cards only as a cost of its own, not as one way of a choice.
  if (costs.some((c) => c.kind === 'exileFromGraveyard')) return failure(ability);
  // CR 118.3: the engine taps for a fixed additional cost only, not as one way of a choice.
  if (costs.some((c) => c.kind === 'tapPermanents')) return failure(ability);
  const missing = missingFeatures([
    ...costs.filter((c) => c.kind !== 'behold').map((c): FeatureRef => `cost:${c.kind}`),
    'ability:additionalCostChoice',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  // Two ways that are the same kind of cost ("sacrifice a creature or sacrifice an artifact") are one cost of a wider description, not a choice.
  const kinds = options.map((way) => (way.length === 1 ? way[0]?.kind : undefined));
  if (kinds.every((k) => k !== undefined) && new Set(kinds).size !== kinds.length) {
    return failure(ability);
  }
  return {
    ok: true,
    value: { ...NONE, additionalCostChoice: options },
    rule: ability.rule,
  };
}

function lowerAdditional(
  ability: Static,
  costs: readonly IrCost[],
  orCosts?: readonly IrCost[],
  optional?: true,
): LowerResult<FaceCosts> {
  if (optional === true) {
    const only = costs[0];
    if (orCosts !== undefined || costs.length !== 1 || only === undefined) return failure(ability);
    // CR 118.8, 701.68a: "As an additional cost to cast ~, you may blight 1."
    if (only.kind === 'blight') {
      const blight = lowerCost(only, { optionalBlight: true });
      return blight.ok
        ? { ok: true, value: { ...NONE, additionalCosts: [blight.value] }, rule: ability.rule }
        : blight;
    }
    // CR 118.8, 601.2b, 607.2a (Redemptor Dreadnought): "you may exile a creature card from your graveyard": one card of the kind, or none, exiled with the permanent the spell becomes.
    if (only.kind === 'exile') {
      const exiled = additional(only);
      if (!exiled.ok) return exiled;
      if (
        exiled.value.kind !== 'exileFromGraveyard' ||
        exiled.value.count !== 1 ||
        exiled.value.countX === true
      ) {
        return failure(ability);
      }
      const blockedExile = missingFeatures([
        'cost:exileFromGraveyard',
        'ability:optionalGraveyardExile',
      ]);
      return blockedExile.length > 0
        ? failure(ability, blockedExile)
        : {
            ok: true,
            value: {
              ...NONE,
              additionalCosts: [{ ...exiled.value, optional: true, linked: true }],
            },
            rule: ability.rule,
          };
    }
    // CR 118.8, 701.59a: "As an additional cost to cast ~, you may collect evidence 8."
    if (only.kind === 'collectEvidence') {
      const evidence = lowerCost(only, { optionalEvidence: true });
      return evidence.ok
        ? { ok: true, value: { ...NONE, additionalCosts: [evidence.value] }, rule: ability.rule }
        : evidence;
    }
    // CR 701.4, 118.8 (Dispelling Exhale): "As an additional cost to cast ~, you may behold a Dragon."
    if (only.kind === 'behold') {
      const beheld = lowerCost(only, { additional: true });
      if (!beheld.ok) return beheld;
      // Orator of Ojutai (CR 701.20a): "you may reveal a Dragon card from your hand" is the same optional cost, the card from the hand only.
      if (beheld.value.kind !== 'behold') return failure(ability);
      return {
        ok: true,
        value: { ...NONE, additionalCosts: [{ ...beheld.value, optional: true }] },
        rule: ability.rule,
      };
    }
    // CR 118.8: "As an additional cost to cast ~, you may waterbend {6}."
    if (only.kind === 'waterbend') {
      const bend = lowerCost(only, { optionalWaterbend: true });
      return bend.ok
        ? { ok: true, value: { ...NONE, additionalCosts: [bend.value] }, rule: ability.rule }
        : bend;
    }
    if (only.kind !== 'exileFromHand' && only.kind !== 'exileAnyFromGraveyard') {
      return failure(ability);
    }
    const cost = additional(only);
    if (!cost.ok) return cost;
    const blocked = missingFeatures([
      only.kind === 'exileFromHand' ? 'cost:exileFromHand' : 'cost:exileAnyFromGraveyard',
    ]);
    return blocked.length > 0
      ? failure(ability, blocked)
      : { ok: true, value: { ...NONE, additionalCosts: [cost.value] }, rule: ability.rule };
  }
  if (orCosts !== undefined)
    return lowerChoice(
      ability,
      costs,
      orCosts.map((c) => [c]),
    );
  const lowered: Cost[] = [];
  for (const ir of costs) {
    const cost = additional(ir);
    if (!cost.ok) return cost;
    lowered.push(cost.value);
  }
  const needs = lowered.filter((c) => c.kind !== 'behold').map((c): FeatureRef => `cost:${c.kind}`);
  // "Pay X life": the caster announces X as the spell is cast (CR 107.3a, D-103).
  if (lowered.some((c) => c.kind === 'payXLife')) needs.push('ability:xCost');
  // "Exile X cards from your graveyard" (CR 107.3a): the X announced for the spell.
  if (lowered.some((c) => c.kind === 'exileFromGraveyard' && c.countX === true)) {
    needs.push('ability:xCost');
  }
  // "Discard X cards" (D-386): X is announced the same way, and the engine pays it as the one discard cost of the spell.
  if (lowered.some((c) => c.kind === 'discardX')) needs.push('ability:xCost');
  // "Sacrifice two creatures" (CR 118.8, 701.21a): a count of permanents, chosen as the cost is paid.
  if (lowered.some((c) => c.kind === 'sacrifice' && c.count !== undefined)) {
    needs.push('ability:additionalSacrificeCount');
  }
  const missing = missingFeatures(needs);
  if (missing.length > 0) return failure(ability, missing);
  // The engine allows one "pay X life" (`checkAdditionalCosts`).
  if (lowered.filter((c) => c.kind === 'payXLife').length > 1) return failure(ability);
  // The engine taps one permanent for the cast (`validateCard`).
  if (lowered.filter((c) => c.kind === 'tapPermanents').length > 1) return failure(ability);
  for (const kind of ['sacrifice', 'discard'] as const) {
    // The engine pays one sacrifice and one discard as additional costs (`checkAdditionalCosts`).
    if (lowered.filter((c) => c.kind === kind).length > 1) return failure(ability);
  }
  // The one discard cost is "discard X cards" or a discard of N cards, not both (`checkAdditionalCosts`, D-386).
  if (lowered.some((c) => c.kind === 'discardX')) {
    if (lowered.filter((c) => c.kind === 'discardX' || c.kind === 'discard').length > 1) {
      return failure(ability);
    }
  }
  return { ok: true, value: { ...NONE, additionalCosts: lowered }, rule: ability.rule };
}

/**
 * "As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way." (D-492, CR 118.8, 601.2b, 603.12, 707.10):
 * the face's additional cost, a `sacrifice` of any number of creatures, and the spell's own "When you cast this spell" ability: if a creature was sacrificed for the cost, copy the spell for
 * each of them (the spell has no new targets for the copies: the words do not say so, CR 707.10).
 */
function lowerSacrificeCopies(
  ability: Static,
  effect: Extract<Static['statement']['effects'][number], { kind: 'optionalSacrificeCopies' }>,
): LowerResult<FaceCosts> {
  const { what } = effect;
  const { count: _counted, anyNumber: _any, atLeastOne: _least, ...described } = what;
  const filter = lowerFilter(described);
  if (!filter.ok) return filter;
  const blocked = missingFeatures([
    'cost:sacrifice',
    'ability:optionalSacrifice',
    'effect:copySpell',
    'trigger:castSpell',
    'condition:sacrificedAsCost',
    'amount:sacrificedAsCost',
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const copies: Ability = {
    kind: 'triggered',
    trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
    interveningIf: { kind: 'sacrificedAsCost' },
    effect: {
      kind: 'copySpell',
      spell: { kind: 'triggerSubject' },
      newTargets: 'no',
      count: { kind: 'sacrificedAsCost' },
    },
  };
  return {
    ok: true,
    value: {
      ...NONE,
      additionalCosts: [{ kind: 'sacrifice', what: filter.value, anyNumber: true }],
      abilities: [copies],
    },
    rule: ability.rule,
  };
}

/**
 * "As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way." (Hierophant
 * Bio-Titan, CR 118.8, 601.2b, 601.2f, 122.1): the engine's `removeCountersReduction` additional cost of the face. The permanents are the player's own, on the battlefield.
 */
function lowerRemoveCountersReduction(
  ability: Static,
  effect: Extract<
    Static['statement']['effects'][number],
    { kind: 'optionalRemoveCountersReduction' }
  >,
): LowerResult<FaceCosts> {
  const { what } = effect;
  if (what.det !== 'a' || what.other || what.count !== undefined || effect.reduction < 1) {
    return failure(ability);
  }
  const filter = lowerFilter(what);
  if (!filter.ok) return filter;
  if (filter.value.controller !== 'you') return failure(ability);
  const blocked = missingFeatures([
    'cost:removeCountersReduction',
    'ability:optionalRemoveCountersReduction',
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  return {
    ok: true,
    value: {
      ...NONE,
      additionalCosts: [
        {
          kind: 'removeCountersReduction',
          counter: effect.counter,
          among: filter.value,
          reduction: effect.reduction,
        },
      ],
    },
    rule: ability.rule,
  };
}

function lowerFree(ability: Static, condition: IrCondition | undefined): LowerResult<FaceCosts> {
  // The alternative cost itself has no `FeatureRef`: it is named by `castAlternatives`.
  if (!SUPPORTED_FEATURES.castAlternatives.includes('free')) return failure(ability);
  let alternative: AlternativeCost = { kind: 'free' };
  if (condition !== undefined) {
    const lowered = lowerCondition(condition);
    if (!lowered.ok) return lowered;
    alternative = { kind: 'free', condition: lowered.value };
  }
  return { ok: true, value: { ...NONE, alternativeCosts: [alternative] }, rule: ability.rule };
}

/**
 * "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost." (Snuff Out, CR 118.9, 118.4, 601.2h): the engine's alternative cost `payLife`: no mana ({0}), the life,
 * and the condition the engine reads for the caster as the spell is cast. The life is a positive whole number.
 */
function lowerLifeAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'lifeAlternative';
  },
): LowerResult<FaceCosts> {
  if (!Number.isSafeInteger(effect.life) || effect.life < 1) return failure(ability);
  // Invigorate: an opponent gains the life, rather than the caster paying it (`payMana` with `opponentGainsLife`).
  const gains = effect.opponentGains === true;
  const blocked = missingFeatures([
    gains ? 'castAlternative:payMana' : 'castAlternative:payLife',
    'cost:mana',
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const mana = [{ kind: 'mana' as const, symbols: ['0'] }];
  let entry: AlternativeCost = gains
    ? { kind: 'payMana', cost: mana, opponentGainsLife: effect.life }
    : { kind: 'payLife', cost: mana, life: effect.life };
  if (effect.condition !== undefined) {
    const lowered = lowerCondition(effect.condition);
    if (!lowered.ok) return lowered;
    entry = { ...entry, condition: lowered.value };
  }
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may pay 1 life and exile a blue card from your hand rather than pay ~'s mana cost." (Force of Will, CR 118.9, 118.3, 601.2b), "If it's not your turn, you may exile a blue card from
 * your hand rather than pay ~'s mana cost." (Force of Negation): the engine's alternative cost `payLife` (with life) or `payMana` ({0}) with the filter of the card exiled from the hand.
 */
function lowerExileHandAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'exileHandAlternative';
  },
): LowerResult<FaceCosts> {
  const life = effect.life;
  if (life !== undefined && (!Number.isSafeInteger(life) || life < 1)) return failure(ability);
  const blocked = missingFeatures([
    life === undefined ? 'castAlternative:payMana' : 'castAlternative:payLife',
    'cost:exileFromHand',
    'cost:mana',
    ...(effect.notYourTurn === true ? ['condition:yourTurn' as const] : []),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const letter = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[effect.color];
  if (letter === undefined) return failure(ability);
  const exileFromHand = { colors: [letter], zone: 'hand', card: true } as ObjectFilter;
  const cost = [{ kind: 'mana' as const, symbols: ['0'] }];
  const condition: Condition | undefined =
    effect.notYourTurn === true ? { kind: 'not', term: { kind: 'yourTurn' } } : undefined;
  const entry: AlternativeCost =
    life === undefined
      ? {
          kind: 'payMana',
          cost,
          exileFromHand,
          ...(effect.count === undefined ? {} : { exileFromHandCount: effect.count }),
          ...(condition === undefined ? {} : { condition }),
        }
      : {
          kind: 'payLife',
          cost,
          life,
          exileFromHand,
          ...(condition === undefined ? {} : { condition }),
        };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may pay {1}{B} rather than pay ~'s mana cost." (Baleful Mastery, CR 118.9, 601.2b, 601.2f): the engine's alternative cost `payMana`: the mana is paid in place of the mana cost, with
 * no other effect on the spell. The mana is plain (no X, no hybrid), as for the named alternative costs.
 */
function lowerManaAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'manaAlternative';
  },
): LowerResult<FaceCosts> {
  if (effect.cost.length === 0) return failure(ability);
  const blocked = missingFeatures(['castAlternative:payMana', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  let entry: AlternativeCost = {
    kind: 'payMana',
    cost: [{ kind: 'mana', symbols: [...effect.cost] }],
  };
  // Whiplash Trap (CR 118.9, 601.2b): "If an opponent had two or more creatures enter ..., you may pay {U} rather than ...": the condition the engine reads for the caster as the spell is cast.
  if (effect.condition !== undefined) {
    const lowered = lowerCondition(effect.condition);
    if (!lowered.ok) return lowered;
    entry = { ...entry, condition: lowered.value };
  }
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may pay {W} and tap four untapped creatures you control with flying rather than pay ~'s mana cost." (stage P33, D-150, CR 118.9, 118.3):
 * the engine's alternative cost `tapPermanents`: its mana, and the number of untapped permanents of the caster's that match the filter,
 * which the engine plans the mana around and asks for. The mana is plain (no X, no hybrid, as for the named alternative costs) and the
 * permanents are described by a filter with no controller (the caster's are meant) and no zone.
 */
function lowerTapAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'tapAlternative';
  },
): LowerResult<FaceCosts> {
  const cost = lowerCost(effect.cost);
  if (!cost.ok) return cost;
  const what = lowerFilter({ ...effect.what, filter: withoutZone(effect.what.filter) });
  if (!what.ok) return what;
  const { controller, ...filter } = what.value;
  if (controller !== undefined && controller !== 'you') return failure(ability);
  if (effect.count < 1) return failure(ability);
  const blocked = missingFeatures([
    'castAlternative:tapPermanents',
    `cost:${cost.value.kind}`,
    ...(filter.keywords === undefined && filter.notKeywords === undefined
      ? []
      : (['selector:keywords'] as const)),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'tapPermanents',
    cost: [cost.value],
    filter,
    count: effect.count,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may cast ~ from your graveyard by paying {B}{B} and sacrificing two creatures rather than paying its mana cost." (issue 159, CR 118.9, 601.2h, 701.21a): the engine's
 * alternative cost `sacrificeFromGraveyard`: its mana, and the number of permanents of the caster's that match the filter, which the engine asks for as it asks for the sacrifice of
 * an additional cost. The mana is plain (no X, no hybrid) and the permanents are described by a filter with no zone (the caster's are meant).
 */
function lowerGraveyardSacrificeAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'graveyardSacrificeAlternative';
  },
): LowerResult<FaceCosts> {
  const cost = lowerCost(effect.cost);
  if (!cost.ok) return cost;
  const what = lowerFilter({ ...effect.what, filter: withoutZone(effect.what.filter) });
  if (!what.ok) return what;
  const { controller, ...filter } = what.value;
  if (controller !== undefined && controller !== 'you') return failure(ability);
  if (effect.count < 1) return failure(ability);
  const blocked = missingFeatures([
    'castAlternative:sacrificeFromGraveyard',
    `cost:${cost.value.kind}`,
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'sacrificeFromGraveyard',
    cost: [cost.value],
    filter,
    count: effect.count,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may sacrifice a nontoken black creature rather than pay ~'s mana cost." (Flare of Malice, CR 118.9, 601.2h, 701.21a): the engine's alternative cost `sacrificePermanents`: no
 * mana ({0}) and the permanents of the caster's that match the filter, which the engine asks for as it asks for the sacrifice of an additional cost.
 */
function lowerSacrificeAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'sacrificeAlternative';
  },
): LowerResult<FaceCosts> {
  const what = lowerFilter({ ...effect.what, filter: withoutZone(effect.what.filter) });
  if (!what.ok) return what;
  const { controller, ...filter } = what.value;
  if (controller !== undefined && controller !== 'you') return failure(ability);
  if (effect.count < 1) return failure(ability);
  const blocked = missingFeatures(['castAlternative:sacrificePermanents', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'sacrificePermanents',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    filter,
    count: effect.count,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "You may return an Island you control to its owner's hand rather than pay ~'s mana cost." (Daze, CR 118.9, 118.3, 601.2h): the engine's alternative cost `returnPermanents`: no mana ({0}) and
 * one permanent of the caster's that matches the filter, which the engine asks for as it pays the cost.
 */
function lowerReturnAlternative(
  ability: Static,
  effect: Extract<IrAbility, { kind: 'static' }>['statement']['effects'][number] & {
    kind: 'returnAlternative';
  },
): LowerResult<FaceCosts> {
  const what = lowerFilter({ ...effect.what, filter: withoutZone(effect.what.filter) });
  if (!what.ok) return what;
  const { controller, ...filter } = what.value;
  if (controller !== 'you') return failure(ability);
  const blocked = missingFeatures(['castAlternative:returnPermanents', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'returnPermanents',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    filter,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: ability.rule };
}

/**
 * "Emerge {5}{U}{U}" (CR 702.119a, 702.119c): the engine's alternative cost `sacrificePermanents` of one creature, the emerge cost as its mana, with `reduceByManaValue` (the
 * sacrificed creature's mana value comes off the total cost in generic mana). A plain mana cost only.
 */
function lowerEmerge(ability: IrKeyword): SpellCostLowering {
  const [only, ...more] = ability.cost ?? [];
  if (only?.kind !== 'mana' || more.length > 0 || ability.params.length > 0) {
    return failure(ability);
  }
  const cost = lowerCost(only);
  if (!cost.ok) return cost;
  const blocked = missingFeatures([
    'castAlternative:sacrificePermanents',
    'ability:emerge',
    `cost:${cost.value.kind}`,
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'sacrificePermanents',
    cost: [cost.value],
    filter: { types: ['creature'] },
    count: 1,
    reduceByManaValue: true,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: 'keyword.emerge' };
}

/**
 * "Morph—Sacrifice another creature." (Gift of Doom, CR 702.37e, 118.3, 701.21a): the engine's morph alternative cost with no mana ({0}) and the filter of the permanent that is
 * sacrificed as the permanent is turned face up (`AlternativeCost.turnUpSacrifice`). One other permanent that a filter describes, nothing more.
 */
function lowerMorphSacrifice(
  ability: IrKeyword,
  cost: Extract<IrCost, { kind: 'sacrifice' }>,
): SpellCostLowering {
  const { what } = cost;
  if (
    what.det !== 'a' ||
    !what.other ||
    what.count !== undefined ||
    what.anyNumber === true ||
    cost.also !== undefined ||
    cost.count !== undefined ||
    cost.differentNames === true
  ) {
    return failure(ability);
  }
  const filter = lowerFilter({ ...what, filter: withoutZone(what.filter) });
  if (!filter.ok) return filter;
  const { controller, ...described } = filter.value;
  if (controller !== undefined && controller !== 'you') return failure(ability);
  const blocked = missingFeatures(['castAlternative:morph', 'ability:morphSacrifice', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'morph',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    turnUpSacrifice: { ...described, other: true },
  };
  return {
    ok: true,
    value: { ...NONE, alternativeCosts: [entry] },
    rule: 'keyword.morph-sacrifice',
  };
}

/**
 * "Morph—Return two Islands you control to their owner's hand." (CR 702.37e, 118.3): the engine's morph alternative cost with no mana ({0}), the filter and the number of the permanents
 * returned as the permanent is turned face up (`AlternativeCost.turnUpReturn`).
 */
function lowerMorphReturn(
  ability: IrKeyword,
  cost: Extract<IrCost, { kind: 'returnToHand' }>,
): SpellCostLowering {
  const { what, count } = cost;
  if (what.det === 'self' || what.other) return failure(ability);
  const filter = lowerFilter({ ...what, filter: withoutZone(what.filter) });
  if (!filter.ok) return filter;
  const { controller, ...described } = filter.value;
  if (controller !== undefined && controller !== 'you') return failure(ability);
  const blocked = missingFeatures(['castAlternative:morph', 'ability:morphReturn', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'morph',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    turnUpReturn: { filter: described, count },
  };
  return {
    ok: true,
    value: { ...NONE, alternativeCosts: [entry] },
    rule: 'keyword.morph-return',
  };
}

/**
 * "Evoke—Exile a red card from your hand." (CR 702.74a, 118.9): the engine's evoke alternative cost with no mana ({0}) and the filter of the card of the hand that is exiled
 * as the spell is cast (`AlternativeCost.exileFromHand`); the sacrifice when it enters is the engine's.
 */
function lowerEvokeExile(
  ability: IrKeyword,
  cost: Extract<IrCost, { kind: 'exileFromHand' }>,
): SpellCostLowering {
  // One card ("a"), not "any number of" (the optional additional cost of another rule).
  if (cost.what.anyNumber === true || cost.what.det !== 'a' || cost.what.plural) {
    return failure(ability);
  }
  const filter = lowerFilter({
    ...cost.what,
    filter: { ...cost.what.filter, zone: 'hand', card: true },
  });
  if (!filter.ok) return filter;
  const blocked = missingFeatures(['castAlternative:evoke', 'cost:exileFromHand', 'cost:mana']);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost = {
    kind: 'evoke',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    exileFromHand: filter.value,
  };
  return { ok: true, value: { ...NONE, alternativeCosts: [entry] }, rule: 'keyword.evoke-exile' };
}

/**
 * The face costs of a static statement that says one, or null when the statement is not about the
 * cost of casting (the caller lowers it as an ability).
 */
export function lowerSpellCosts(ability: Static): SpellCostLowering | null {
  const [effect, ...more] = ability.statement.effects;
  if (effect === undefined || more.length > 0) return null;
  if (effect.kind === 'bargain') {
    const blocked = missingFeatures(['cost:sacrifice']);
    if (blocked.length > 0) return failure(ability, blocked);
    // CR 702.166a: "you may sacrifice an artifact, enchantment, or token".
    const what: ObjectFilter = {
      anyOf: [{ types: ['artifact'] }, { types: ['enchantment'] }, { token: true }],
    };
    return {
      ok: true,
      value: { ...NONE, additionalCosts: [{ kind: 'sacrifice', what, bargain: true }] },
      rule: ability.rule,
    };
  }
  if (effect.kind === 'additionalCost') {
    return lowerAdditional(ability, effect.costs, effect.orCosts, effect.optional);
  }
  if (effect.kind === 'optionalSacrificeCopies') return lowerSacrificeCopies(ability, effect);
  if (effect.kind === 'optionalRemoveCountersReduction') {
    return lowerRemoveCountersReduction(ability, effect);
  }
  if (effect.kind === 'freeCast') return lowerFree(ability, effect.condition);
  if (effect.kind === 'lifeAlternative') return lowerLifeAlternative(ability, effect);
  if (effect.kind === 'manaAlternative') return lowerManaAlternative(ability, effect);
  if (effect.kind === 'exileHandAlternative') return lowerExileHandAlternative(ability, effect);
  if (effect.kind === 'tapAlternative') return lowerTapAlternative(ability, effect);
  if (effect.kind === 'graveyardSacrificeAlternative') {
    return lowerGraveyardSacrificeAlternative(ability, effect);
  }
  if (effect.kind === 'sacrificeAlternative') return lowerSacrificeAlternative(ability, effect);
  if (effect.kind === 'returnAlternative') return lowerReturnAlternative(ability, effect);
  return null;
}

/**
 * The keywords that are alternative costs of the engine (stage P22, D-121; Spectacle and Escape: P23, D-124;
 * Madness and Foretell: P26, D-128; Miracle, with an {X} allowed in its cost: D-274; Harmonize and Madness, likewise).
 */
const NAMED_ALTERNATIVES = [
  'overload',
  'evoke',
  'dash',
  'warp',
  'bestow',
  'mutate',
  'spectacle',
  'freerunning',
  'prowl',
  'escape',
  'harmonize',
  'disturb',
  'madness',
  'miracle',
  'foretell',
  'morph',
  'disguise',
  'impending',
  'awaken',
  'blitz',
  'sneak',
  'webSlinging',
] as const;
type NamedAlternative = (typeof NAMED_ALTERNATIVES)[number];

const isNamedAlternative = (name: string): name is NamedAlternative =>
  (NAMED_ALTERNATIVES as readonly string[]).includes(name);

/**
 * "Overload {6}{U}", "Evoke {2}{U}", "Dash {1}{R}", "Spectacle {R}" and "Escape—{G}{G}{U}{U}, Exile five other
 * cards from your graveyard." (CR 702.96a, 702.74a, 702.109a, 702.137a, 702.138a; D-121, D-124): the keyword
 * is an alternative cost of the face, `{ kind, cost: [mana] }` and for Escape `exile`, the number of other
 * cards of the graveyard; the engine owns the text change, the sacrifice, the haste and the return, the
 * condition of Spectacle and the exile of Escape. "Madness {1}{B}{B}" and "Foretell {4}{R}{R}" (CR 702.35a,
 * 702.143a; stage P26, D-128) are the same shape: the engine owns the discard replacement and the cast from
 * exile of Madness and the special action of Foretell (the cost on the line is what the cast from exile costs). The cost is plain mana without {X} (the only cost the engine
 * pays, `checkAlternativeCosts`). Whether the face can have it (an instant or sorcery for Overload, a permanent
 * for Evoke, a creature for Dash, not a land for Spectacle and Escape, no Delve beside Escape) and the second
 * one of a kind are `validateCard`'s refusals. Null when the keyword is not one of them (the caller lowers it
 * as an ability).
 */
export function lowerAlternativeKeyword(ability: IrKeyword): SpellCostLowering | null {
  // CR 702.119a (Emerge): the sacrifice of one creature with its mana value off the cost.
  if (ability.name === 'emerge') return lowerEmerge(ability);
  // CR 702.37b: Megamorph is a variant of morph, lowered to the morph alternative cost with the engine's `megamorph` flag.
  const megamorph = ability.name === 'megamorph';
  // CR 702.188a: the keyword is written "web-slinging"; the engine's kind is `webSlinging`.
  const name = megamorph ? 'morph' : ability.name === 'web-slinging' ? 'webSlinging' : ability.name;
  if (!isNamedAlternative(name)) return null;
  const kind = name;
  const [only, ...more] = ability.cost ?? [];
  if (kind === 'evoke' && only?.kind === 'exileFromHand') {
    return more.length > 0 || ability.params.length > 0
      ? failure(ability)
      : lowerEvokeExile(ability, only);
  }
  if (kind === 'morph' && !megamorph && only?.kind === 'sacrifice') {
    return more.length > 0 || ability.params.length > 0
      ? failure(ability)
      : lowerMorphSacrifice(ability, only);
  }
  if (kind === 'morph' && !megamorph && only?.kind === 'returnToHand') {
    return more.length > 0 || ability.params.length > 0
      ? failure(ability)
      : lowerMorphReturn(ability, only);
  }
  // CR 702.35a, 119.4 ("Madness—{2}{B}, Pay 8 life."): a madness cost may pay a fixed number of life besides the mana.
  const [life, ...afterLife] = more;
  const madnessLife = kind === 'madness' && life?.kind === 'payLife' && afterLife.length === 0;
  if (only?.kind !== 'mana' || (more.length > 0 && !madnessLife)) return failure(ability);
  // Escape has the number of cards as its one parameter; the others have none.
  const [count, ...rest] = ability.params;
  let exile = 0;
  if (kind === 'escape') {
    if (count?.kind !== 'number' || rest.length > 0) return failure(ability);
    if (!Number.isSafeInteger(count.value) || count.value < 1 || count.value > 9) {
      return failure(ability);
    }
    exile = count.value;
  } else if (kind === 'impending' || kind === 'awaken') {
    // CR 702.176a, 702.113a: the number of time counters (impending) or +1/+1 counters (awaken) is the one parameter.
    if (count?.kind !== 'number' || rest.length > 0) return failure(ability);
    if (!Number.isSafeInteger(count.value) || count.value < 1 || count.value > 9) {
      return failure(ability);
    }
    exile = count.value;
  } else if (kind === 'blitz') {
    // CR 702.152a, 118.3: "Blitz—{2}{R}{R}, Discard a card." has the number of cards discarded as its one parameter; "Blitz {2}{B}" has none.
    if (count !== undefined) {
      if (count.kind !== 'number' || rest.length > 0 || count.value !== 1) return failure(ability);
      exile = count.value;
    }
  } else if (count !== undefined) {
    return failure(ability);
  }
  // A hybrid symbol or an {X} is refused here, as the engine's own check would; Miracle's, Harmonize's and Madness's costs may have an {X} (D-274, CR 107.3a), and so may a morph or
  // megamorph cost (CR 702.37e, Bane of the Living: announced as the permanent is turned face up), and an overload cost (Street Spasm, "Overload {X}{X}{R}{R}").
  const cost = lowerCost(only, {
    x:
      kind === 'miracle' ||
      kind === 'harmonize' ||
      kind === 'madness' ||
      kind === 'morph' ||
      kind === 'overload',
    hybrid: kind === 'mutate',
  });
  if (!cost.ok) return cost;
  // CR 119.4: the life of a madness cost, as the engine pays it with the mana.
  const lifeCost = madnessLife && life !== undefined ? lowerCost(life) : null;
  if (lifeCost !== null && !lifeCost.ok) return lifeCost;
  const blocked = missingFeatures([
    `castAlternative:${kind}`,
    `cost:${cost.value.kind}`,
    ...(lifeCost === null ? [] : ([`cost:${lifeCost.value.kind}`] as const)),
    ...(megamorph ? (['ability:megamorph'] as const) : []),
  ]);
  if (blocked.length > 0) return failure(ability, blocked);
  const entry: AlternativeCost =
    kind === 'escape'
      ? {
          kind,
          cost: [cost.value],
          exile,
          ...(ability.exilesLand === true ? { exilePermanent: { types: ['land'] as const } } : {}),
        }
      : kind === 'impending' || kind === 'awaken'
        ? { kind, cost: [cost.value], counters: exile }
        : kind === 'blitz'
          ? { kind, cost: [cost.value], ...(exile > 0 ? { discard: exile } : {}) }
          : kind === 'morph' && megamorph
            ? { kind, cost: [cost.value], megamorph: true as const }
            : { kind, cost: lifeCost === null ? [cost.value] : [cost.value, lifeCost.value] };
  return {
    ok: true,
    value: { ...NONE, alternativeCosts: [entry] },
    rule:
      lifeCost !== null
        ? 'keyword.madness-life'
        : megamorph
          ? 'keyword.megamorph'
          : `keyword.${kind}`,
  };
}

/** Features the lowering of the named alternative costs can name, for the dimension test. */
export const ALTERNATIVE_COST_NEEDS: readonly FeatureRef[] = [
  'castAlternative:overload',
  'castAlternative:evoke',
  'castAlternative:dash',
  'castAlternative:bestow',
  'castAlternative:mutate',
  'castAlternative:spectacle',
  'castAlternative:freerunning',
  'castAlternative:prowl',
  'castAlternative:escape',
  'castAlternative:harmonize',
  'castAlternative:madness',
  'castAlternative:miracle',
  'castAlternative:foretell',
  'castAlternative:morph',
  'ability:megamorph',
  'ability:morphSacrifice',
  'ability:morphReturn',
  'castAlternative:disguise',
  'castAlternative:impending',
  'castAlternative:awaken',
  'castAlternative:blitz',
  'castAlternative:sneak',
  'castAlternative:webSlinging',
  // Daze: the permanent the cost returns.
  'castAlternative:returnPermanents',
  // Snuff Out: "you may pay 4 life rather than pay ~'s mana cost".
  'castAlternative:payLife',
  'cost:mana',
  'cost:exileFromHand',
];
