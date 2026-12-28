/**
 * Derived characteristics (SPEC 4.2 "Derived characteristics", CR 613). Current power,
 * toughness, types, colors and abilities are never stored on an object. They are computed here
 * from base characteristics plus whatever modifies them, layer by layer (CR 613.1):
 *
 *   layer 1         the copiable values: the card's face or the token's characteristics, or what a
 *                   copy effect gave the object instead (`copiable.ts`, CR 613.2a, 707.2)
 *   layer 4, 5      "becomes a Frog", "becomes an artifact creature" (a crewed Vehicle), "becomes blue":
 *                   continuous effects (`derive-layers.ts`)
 *   layer 6         keyword expansions (`derive-keywords.ts`: Cycling, Equip, Prowess, Ward, Crew), then
 *                   keywords and mana abilities granted by static abilities of permanents
 *                   (`derive-statics.ts`, D-099) and keywords granted by effects, and "loses all
 *                   abilities", in timestamp order (CR 613.7)
 *   layer 7a        characteristic-defining power and toughness ("~'s power and toughness are each
 *                   equal to the number of cards in your hand", CR 604.3, 613.4a), in every zone
 *                   (`derive-count.ts`, D-115)
 *   layer 7b, 7c    "base power and toughness 1/1", then counters (CR 122.1b), "+N/+N" effects and
 *                   static abilities, whose counted amounts follow the board (CR 611.3a)
 *
 * Changeling and Devoid (CR 702.73a, 702.114a) are characteristic-defining abilities: layers 4 and 5 apply them
 * first (CR 613.3) from the printed abilities, in every zone (D-110); `derive-view.ts` holds layers 1, 4 and 5,
 * which counting reads without `derive` (D-115).
 *
 * What the static abilities of permanents match is read after layers 4 and 5, which come first.
 * Layer 1 (copy effects, CR 613.2a) is the base: `copiableValues` (rules/copiable.ts) gives the
 * printed values or what a `copy` effect replaced them with. Layer 2 (control, CR 613.1b) is not
 * a characteristic: `controllerOf` (rules/control.ts) derives who controls a permanent, before everything here and
 * without `derive`. Layer 3 (text, CR 613.1c) is `textValuesOf` (`text-change.ts`), applied to the copiable values before layer 4; 7d has nothing to apply yet, and neither does the dependency system (CR 613.8); see
 * docs/ROADMAP.md. Callers already go through this one
 * function, so adding them changes nothing outside the rules folder.
 */
import type { Ability, Keyword, Restriction } from '../ast/types';
import type { CardType, Color, PtValue, Subtype, Supertype } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { alternativeAbilitiesOf } from './derive-alt';
import { characteristicPtOf, grantedPtSets, stillHas } from './derive-count';
import {
  expandKeywords,
  keywordKindsOf,
  landwalkTypesOf,
  OFFSPRING_ABILITY,
} from './derive-keywords';
import {
  applyAbilityLayer,
  applyPtLayers,
  applySupertypes,
  basePtOf,
  counterPtBonus,
  effectsOn,
  type StaticGrant,
} from './derive-layers';
import {
  type BlockLimit,
  hasStaticGrantSources,
  type StaticBase,
  type StaticSet,
  staticEffectsOn,
} from './derive-statics';
import { manaCostOf, typeLayersOf } from './derive-view';
import { grantedStaticSources, grantedStaticsOn } from './granted-statics';
import { keywordCounterAbilities } from './keyword-counters';
import { landTypeAbilities, landTypeSetIds } from './land-types';
import { hasLostAbilities } from './lost-abilities';
import { attachedLandTypeSetIds, groupLandTypeSetIds } from './lost-abilities-core';
import { manaValueOfCost } from './mana-value';
import { hasNoAbilities } from './no-abilities';
import { isRingBearerOf } from './ring-bearer';
import { SUSPECT_CANT_BLOCK, SUSPECT_MENACE } from './suspected';
import { textValuesOf } from './text-change';

/** The characteristics and abilities `derive` computes, without the object's attachments. */
interface DerivedBase {
  readonly name: string;
  readonly manaCost: readonly string[] | null;
  readonly supertypes: readonly Supertype[];
  readonly types: readonly CardType[];
  readonly subtypes: readonly Subtype[];
  readonly colors: readonly Color[];
  readonly power: number | null;
  readonly toughness: number | null;
  readonly loyalty: number | null;
  readonly abilities: readonly Ability[];
}

export interface Derived extends DerivedBase {
  /**
   * What the object can't do or must do as the rules read it (D-094, CR 613.11): from its own and
   * other permanents' static abilities and from `restrict` effects. Read where the rule acts.
   */
  readonly restrictions: readonly Restriction[];
  /** The players that goad it (issue 201, CR 701.15), from static abilities. Read where attackers are declared. */
  readonly goadedBy: readonly SeatId[];
  /** The other permanents with a static ability that applies to it now (`StaticEffects.affectedBy`). For the view. */
  readonly affectedBy: readonly ObjectId[];
  /** The creatures this one can't be blocked by, from static abilities (CR 509.1b, D-139). Read where blockers are declared. */
  readonly blockLimits: readonly BlockLimit[];
  /** The creatures that must block this one if able, one requirement each (CR 509.1c). Read where blockers are declared. */
  readonly blockNeeds: readonly BlockLimit[];
  /** The attackers it can't block (`cantBlockCreatures`, CR 509.1a). */
  readonly blockBars: readonly BlockLimit[];
  /**
   * The base power and toughness (CR 208.4b, D-431): the values after characteristic-defining abilities and the effects that set them (layer 7b), ignoring counters and
   * the effects that only modify them (layer 7c). Null for an object with no power or toughness.
   */
  readonly basePower: number | null;
  readonly baseToughness: number | null;
  /** Auras and Equipment on the battlefield attached to this permanent (CR 301.5a, 303.4b). */
  readonly attachments: readonly ObjectId[];
  /** The permanent this Aura or Equipment is attached to, while that is still on the battlefield. */
  readonly attachedTo: ObjectId | null;
}

/**
 * A printed number, null for an object with none. A printed "*" is defined by a characteristic-defining
 * ability, which layer 7a applies (`characteristicPtOf`, CR 604.3, 208.2a): until it does the star is 0, which is
 * what it stays for a creature that lost the ability (CR 613.1f; `validateCard` allows a star only with
 * the ability printed, so no other card has one).
 */
function ptNumber(value: PtValue | null): number | null {
  return value === '*' ? 0 : value;
}

/**
 * `derive` is a pure function of its two arguments, and neither is ever changed in place (every change of the game makes a new
 * state, `state/ops.ts`; an object that changes is a new object), while one state is asked about the same object many times: the
 * legal actions of a priority decision derive every permanent once for each ability, each mana source, each cost. The answer is
 * kept for the pair, by the identity of both: a new state, or the same object in another state, is a new key, so nothing can go
 * stale and the cache holds nothing the pair does not determine. The result is read-only (`Derived` is readonly all through) and
 * is shared by the callers.
 */
const derived = new WeakMap<GameState, WeakMap<GameObject, Derived>>();

export function derive(state: GameState, obj: GameObject): Derived {
  let perState = derived.get(state);
  if (perState === undefined) {
    perState = new WeakMap();
    derived.set(state, perState);
  }
  let hit = perState.get(obj);
  if (hit === undefined) {
    hit = deriveFresh(state, obj);
    perState.set(obj, hit);
  }
  return hit;
}

/**
 * D-149 (CR 613.1f, 613.4c, 613.8): the keywords without parameters an object has after layer 6, for a count in a static ability
 * of layer 7c that names a keyword ("for each other creature you control with flying"). It is `derive` stopped before layer 7:
 * the "+N/+N" static abilities are not applied (they are layer 7, which depends on layer 6 and never the other way round), so
 * counting the keywords of other objects cannot loop. Kept for the pair (state, object) like `derive`.
 */
const layerSix = new WeakMap<GameState, WeakMap<GameObject, readonly Keyword['kind'][]>>();

export function keywordsAfterLayer6(state: GameState, obj: GameObject): readonly Keyword['kind'][] {
  let perState = layerSix.get(state);
  if (perState === undefined) {
    perState = new WeakMap();
    layerSix.set(state, perState);
  }
  let hit = perState.get(obj);
  if (hit === undefined) {
    hit = keywordKindsOf(deriveFresh(state, obj, true).abilities);
    perState.set(obj, hit);
  }
  return hit;
}

/** The permanents whose abilities `abilitiesAfterLayer6` is reading now: one that reads itself again (two permanents that copy the abilities of each other's lands) gets none. */
const readingAbilities = new Set<ObjectId>();

/**
 * The abilities `obj` has after layer 6 (CR 613.1f), for a static ability that copies the abilities of the permanents on the battlefield ("has all activated abilities of all lands on the
 * battlefield", Manascape Refractor): `derive` stopped before layer 7, without the second pass that reads what other permanents give (a static ability cannot be copied this way). Two
 * permanents that each copy the abilities of the other do not loop: the one being read already gives none of the abilities it would copy.
 */
function abilitiesAfterLayer6(state: GameState, obj: GameObject): readonly Ability[] {
  if (readingAbilities.has(obj.id)) return [];
  readingAbilities.add(obj.id);
  try {
    return deriveFresh(state, obj, true, false).abilities;
  } finally {
    readingAbilities.delete(obj.id);
  }
}

const powerBeforeGoad = new WeakMap<GameState, WeakMap<GameObject, number | null>>();

/**
 * The power of `obj` after layer 7 without the goad of a group that compares power with its source (CR 701.15a, 613.4): what such a source reads of itself and of other
 * sources, so that two of them cannot depend on each other. Kept for the pair (state, object) like `derive`.
 */
export function powerBeforeGoadOf(state: GameState, obj: GameObject): number | null {
  let perState = powerBeforeGoad.get(state);
  if (perState === undefined) {
    perState = new WeakMap();
    powerBeforeGoad.set(state, perState);
  }
  let hit = perState.get(obj);
  if (hit === undefined) {
    hit = deriveFresh(state, obj, false, true, true).power;
    perState.set(obj, hit);
  }
  return hit;
}

function deriveFresh(
  state: GameState,
  obj: GameObject,
  layer6Only = false,
  secondPass = true,
  skipPowerGoad = false,
): Derived {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) {
    // Abilities on the stack are not cards; they carry no characteristics here. A copy of a spell is a spell
    // with the values of the face it copies (CR 707.10, D-129), read by `copiableValues`.
    return finish(
      state,
      obj,
      {
        name: '',
        manaCost: null,
        supertypes: [],
        types: [],
        subtypes: [],
        colors: [],
        power: null,
        toughness: null,
        loyalty: null,
        abilities: [],
      },
      layer6Only,
      secondPass,
      skipPowerGoad,
    );
  }
  // Layer 1 (CR 613.2a): the copiable values, which a copy effect replaces (rules/copiable.ts).
  // Layer 3 (CR 613.1c): the text-changing effects on the object, applied to those values (rules/text-change.ts).
  const { characteristics: c, abilities } = textValuesOf(state, obj);
  return finish(
    state,
    obj,
    {
      name: c.name,
      manaCost: manaCostOf(state, obj, c.manaCost),
      supertypes: c.supertypes,
      types: c.types,
      subtypes: c.subtypes,
      colors: c.colors,
      power: ptNumber(c.power),
      toughness: ptNumber(c.toughness),
      loyalty: c.loyalty,
      abilities,
    },
    layer6Only,
    secondPass,
    skipPowerGoad,
  );
}

/** The continuous effects on `obj` with the base power and toughness its permanents' static abilities set (layer 7b), by timestamp. */
function withStaticSets(
  obj: GameObject,
  effects: readonly ContinuousEffect[],
  sets: readonly StaticSet[],
): readonly ContinuousEffect[] {
  if (sets.length === 0) return effects;
  const own: ContinuousEffect[] = sets.map((s, i) => ({
    id: `static:${obj.id}:setPt:${i}`,
    timestamp: s.timestamp,
    objects: [obj.id],
    until: 'permanent',
    change: { kind: 'setPt', power: s.power, toughness: s.toughness },
  }));
  return [...effects, ...own].sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * D-653 (CR 604.1, 109.5, 613.1b): a keyword an effect gives only "during your turn" (`duringYourTurn`) is given while it is its controller's turn, the controller the object has now.
 * The effects are left as they are when none says so (the usual case).
 */
function turnLimited(
  state: GameState,
  obj: GameObject,
  effects: readonly ContinuousEffect[],
): readonly ContinuousEffect[] {
  const limited = (e: ContinuousEffect) =>
    e.change.kind === 'grantKeyword' && e.change.duringYourTurn === true;
  if (!effects.some(limited)) return effects;
  const mine = state.turn.activeSeat === controllerOf(state, obj);
  return mine ? effects : effects.filter((e) => !limited(e));
}

function finish(
  state: GameState,
  obj: GameObject,
  base: DerivedBase,
  layer6Only = false,
  secondPass = true,
  skipPowerGoad = false,
): Derived {
  // CR 701.54c (D-196): "Your Ring-bearer is legendary", an ability of the Ring (an emblem): a supertype added in layer 4, which no
  // creature's loss of abilities removes.
  const ringed: DerivedBase =
    obj.ringBearer !== undefined &&
    !base.supertypes.includes('legendary') &&
    isRingBearerOf(state, obj, obj.ringBearer)
      ? { ...base, supertypes: [...base.supertypes, 'legendary'] }
      : base;
  const effects = turnLimited(state, obj, effectsOn(state, obj.id));
  // CR 205.4a, 613.1d (Cacophony Unleashed): "becomes a legendary ... creature": supertypes an effect adds, in layer 4.
  const supertypes = applySupertypes(ringed.supertypes, effects);
  const seed: DerivedBase = supertypes === ringed.supertypes ? ringed : { ...ringed, supertypes };
  // Layers 4 and 5 (CR 613.1d, 613.1e). They come first because what static abilities affect is
  // matched against their result (a lord of Frogs affects a creature that became a Frog).
  // Changeling and Devoid (CR 702.73a, 702.114a) are characteristic-defining abilities that work in every
  // zone, so `derive` reads them from the printed (copiable) abilities of an object wherever it is.
  const line = typeLayersOf(state, obj, seed, effects);
  // The supertypes a static ability adds (CR 205.4a, 613.1d, On Serra's Wings) are in `line`, with the ones the effects of resolved spells added.
  const input: DerivedBase =
    line.supertypes === seed.supertypes ? seed : { ...seed, supertypes: line.supertypes };
  const colors = line.colors;
  // CR 208.3: a noncreature permanent has no power or toughness, even with some printed on its card.
  const creature = obj.zone !== 'battlefield' || line.types.includes('creature');
  const counters = counterPtBonus(obj.counters);
  // Layer 7a (CR 613.4a, 604.3): a characteristic-defining ability sets what it defines, wherever the
  // object is. Counting reads the types as layer 4 leaves them, never a power or toughness.
  const defined = characteristicPtOf(state, obj, input.abilities);
  // CR 208.3a: effects that set or modify the power and toughness of a noncreature stay in the list but do nothing until it is a creature.
  const NO_PT = { power: null, toughness: null };
  const ptBase = !creature
    ? { power: null, toughness: null }
    : defined === null
      ? input
      : {
          power: defined.power ?? input.power,
          toughness: defined.toughness ?? input.toughness,
        };
  // Layer 6 (CR 613.1f) starts from the printed abilities and the expansions of their keywords,
  // which are appended, so every ability keeps the index it had (triggers and activations refer
  // to indexes). Grants and "loses all abilities" follow in timestamp order.
  // The abilities of an evoked permanent (D-121) are appended too, and "loses all abilities" removes them.
  // CR 305.6, 305.7 (D-474): a land whose basic land types an effect set loses the abilities of its rules text; a land that has basic land types it did not
  // print, from an effect, has their mana abilities (appended after what it keeps).
  const land = landTypeAbilities(
    input,
    line,
    landTypeSetIds(effects).has(obj.id) ||
      (obj.zone === 'battlefield' && groupLandTypeSetIds(state).has(obj.id)),
    obj.zone === 'battlefield' && attachedLandTypeSetIds(state).has(obj.id),
  );
  const printed = land.dropsRulesText ? [] : expandKeywords(input.abilities);
  // CR 702.175a, 613.1f: the permanent of a spell that paid an offspring cost a static ability gave it has the trigger the keyword stands for.
  const own = land.dropsRulesText
    ? []
    : obj.offspringGranted === true
      ? [...alternativeAbilitiesOf(state, obj), OFFSPRING_ABILITY]
      : alternativeAbilitiesOf(state, obj);
  // CR 122.1b (D-430): the keywords of the object's keyword counters, after everything it has printed.
  const counted = keywordCounterAbilities(
    obj.counters,
    own.length === 0 ? printed : [...printed, ...own],
  );
  const start = land.gained.length === 0 ? counted : [...counted, ...land.gained];
  // CR 604.3a, 613.4b, 613.7: a power and toughness ability a resolved effect gave the object sets them in layer 7b at that effect's timestamp, while the object still has it
  // after layer 6 (`abilitiesNow`, asked only when there is such an effect).
  const ptEffects = (abilitiesNow: () => readonly Ability[]) =>
    grantedPtSets(state, obj, effects, (ability) => stillHas(abilitiesNow(), ability));
  // Layer 7b of static abilities (D-139): "base power and toughness 5/3" is a `setPt` with its permanent's timestamp, in order with the
  // ones resolved spells made (CR 613.7).
  const ptAfter = (
    power: number,
    toughness: number,
    sets: readonly StaticSet[],
    abilitiesNow: () => readonly Ability[],
  ) =>
    creature
      ? applyPtLayers(
          ptBase,
          withStaticSets(obj, ptEffects(abilitiesNow), sets),
          counters,
          power,
          toughness,
        )
      : NO_PT;
  const ptWith = (
    power: number,
    toughness: number,
    sets: readonly StaticSet[] = [],
    grants: readonly StaticGrant[] = [],
  ) => ptAfter(power, toughness, sets, () => applyAbilityLayer(start, grants, effects));
  const staticBase: StaticBase = {
    ...input,
    types: line.types,
    subtypes: line.subtypes,
    colors,
    // Read only by a static ability that compares mana value: not worked out for every `derive`.
    get manaValue() {
      return manaValueOfCost(input.manaCost, obj);
    },
    // D-149: read only by a static ability whose subject names a keyword, with the grants it depends on.
    keywordsWith: (grants) => keywordKindsOf(applyAbilityLayer(start, grants, effects)),
    landwalksWith: (grants) => landwalkTypesOf(applyAbilityLayer(start, grants, effects)),
    // CR 113.12 (Ruxa): read only by a static ability whose subject says "with no abilities", with the grants it depends on.
    noAbilitiesWith: (grants) =>
      hasNoAbilities(state, obj, applyAbilityLayer(start, grants, effects)),
    // D-149: what a count of layer 7c reads of the other objects it counts (`keywordsAfterLayer6`).
    keywordsOf: (other) => keywordsAfterLayer6(state, other),
    // CR 613.1f (Manascape Refractor): the abilities another permanent has after layer 6.
    abilitiesOf: (other) => abilitiesAfterLayer6(state, other),
    layer6Only,
    skipPowerGoad,
    powerBeforeGoadOf: (other) => powerBeforeGoadOf(state, other),
    ptWith,
  };
  const fx = staticEffectsOn(state, obj, staticBase);
  // Second pass (CR 604.1, 613.1f, 613.8; Dancer's Chakrams): the "+N/+N" and keywords that static abilities given to other permanents give to this one, read from what each permanent
  // has after layer 6. Skipped while that list is being made (`secondPass` false), which is the first pass it reads.
  const given =
    secondPass && obj.zone === 'battlefield' && hasStaticGrantSources(state)
      ? grantedStaticsOn(
          state,
          obj,
          staticBase,
          grantedStaticSources(state, (other) => deriveFresh(state, other, true, false).abilities),
        )
      : null;
  // CR 701.60c: a suspected permanent has menace and "This creature can't block", given in layer 6 at the timestamp of the moment it was suspected.
  const suspectGrants: readonly StaticGrant[] =
    obj.zone === 'battlefield' && obj.suspected !== undefined
      ? [
          { ability: SUSPECT_MENACE, timestamp: obj.suspected },
          { ability: SUSPECT_CANT_BLOCK, timestamp: obj.suspected },
        ]
      : [];
  const staticGrants =
    given === null || given.grants.length === 0 ? fx.grants : [...fx.grants, ...given.grants];
  const abilities = applyAbilityLayer(
    start,
    suspectGrants.length === 0 ? staticGrants : [...suspectGrants, ...staticGrants],
    effects,
  );
  // CR 208.4b (D-431): the base power and toughness are what layer 7b leaves, before any counter or "+N/+N" effect of layer 7c.
  const baseValues = creature
    ? basePtOf(
        ptBase,
        withStaticSets(
          obj,
          ptEffects(() => abilities),
          fx.sets,
        ),
      )
    : NO_PT;
  const typed: Derived = {
    ...input,
    name: line.name ?? input.name,
    basePower: baseValues.power,
    baseToughness: baseValues.toughness,
    types: line.types,
    subtypes: line.subtypes,
    colors,
    abilities,
    restrictions: restrictionsOf(state, obj, input.abilities, fx.restrictions, effects, abilities),
    goadedBy: fx.goadedBy,
    affectedBy:
      given === null || given.affectedBy.length === 0
        ? fx.affectedBy
        : [...fx.affectedBy, ...given.affectedBy.filter((id) => !fx.affectedBy.includes(id))],
    blockLimits: blockLimitsOf(state, obj, fx.blockLimits, effects),
    blockNeeds: fx.blockNeeds,
    blockBars: fx.blockBars,
    attachments: fx.attachments,
    attachedTo: fx.attachedTo,
  };
  // `keywordsAfterLayer6` stops here: the keywords are in `abilities`, nothing of layer 7 is read.
  if (layer6Only) return typed;
  // Layers 7b and 7c (CR 613.4b, 613.4c).
  const pt = ptAfter(
    fx.power + (given?.power ?? 0),
    fx.toughness + (given?.toughness ?? 0),
    fx.sets,
    () => abilities,
  );
  if (pt.power === typed.power && pt.toughness === typed.toughness) return typed;
  return { ...typed, power: pt.power, toughness: pt.toughness };
}

/**
 * CR 509.1b, 613.11: the limits on who can block the object: those of the static abilities that reach it and those of the `restrict` effects with `blockers` ("can't be blocked this turn
 * except by Spirits"), which are not abilities and stay when the object loses its abilities. A limit of an effect is read for the controller of the object, with no source.
 */
function blockLimitsOf(
  state: GameState,
  obj: GameObject,
  fromStatics: readonly BlockLimit[],
  effects: readonly ContinuousEffect[],
): readonly BlockLimit[] {
  let out = fromStatics;
  for (const e of effects) {
    if (e.change.kind !== 'restrict' || e.change.blockers === undefined) continue;
    out = [
      ...out,
      { filter: e.change.blockers, controller: controllerOf(state, obj), source: obj.id },
    ];
  }
  return out;
}

/**
 * CR 613.11: the restrictions are applied after every layer, so what an object lost in layer 6 does
 * not matter to a `restrict` effect; a static ability's restriction is gone with the ability (its
 * permanent's `hasLostAbilities`, read where the index is built). A spell on the stack has no
 * permanent to index, so the `this` restrictions of its own abilities are read here (CR 113.6g:
 * "can't be countered" functions on the stack).
 */
function restrictionsOf(
  state: GameState,
  obj: GameObject,
  printed: readonly Ability[],
  fromStatics: readonly Restriction[],
  effects: readonly ContinuousEffect[],
  abilities: readonly Ability[],
): readonly Restriction[] {
  let own = fromStatics;
  // CR 701.60c: "This creature can't block" of a suspected permanent comes with the ability the layers left it.
  if (abilities.includes(SUSPECT_CANT_BLOCK) && !own.includes('cantBlock')) {
    own = [...own, 'cantBlock'];
  }
  // CR 702.147a (D-478): the static ability of Decayed, "This creature can't block", is part of the keyword: it comes with the keyword from wherever the object has it (printed,
  // granted in layer 6, or a decayed counter) and goes with it when the object loses its abilities, so it is read from the abilities the layers leave.
  if (
    abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'decayed') &&
    !own.includes('cantBlock')
  ) {
    own = [...own, 'cantBlock'];
  }
  if (
    obj.zone === 'stack' &&
    (obj.card !== null || obj.copyOf !== undefined) &&
    !hasLostAbilities(state, obj.id)
  ) {
    for (const a of printed) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'restriction' &&
        a.static.subject.kind === 'this'
      ) {
        if (!own.includes(a.static.restriction)) own = [...own, a.static.restriction];
      }
    }
  }
  let out = own;
  for (const e of effects) {
    // "Can't be blocked this turn except by Spirits" limits who may block (`blockLimits`); it is not an unconditional restriction.
    if (e.change.kind === 'restrict' && e.change.blockers !== undefined) continue;
    if (e.change.kind === 'restrict' && !out.includes(e.change.restriction)) {
      out = [...out, e.change.restriction];
    }
  }
  return out;
}

/** The rules text of an object: the face up, or the token's own, or what a copy effect copied. */
export function oracleTextOf(state: GameState, obj: GameObject): string {
  return copiableValues(state, obj).characteristics.oracleText;
}
