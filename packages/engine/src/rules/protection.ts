/**
 * Protection from a color or a card type (CR 702.16, D-229, D-376): the DEBT of a permanent that has it. Damage that would be dealt to it by a source of that color is
 * prevented (CR 702.16e), it can't be enchanted or equipped by an Aura or Equipment of that color (CR 702.16d), it can't be blocked by creatures of
 * that color (CR 702.16f), and it can't be the target of spells or of abilities from sources of that color (CR 702.16b). The color of a source is read
 * as it is now, or as it last was when the source has left (CR 113.7a). A colorless source has no color, so protection from a color never stops it.
 * Protection from a card type (D-376, CR 702.16a) is read the same way: it applies to sources that are permanents of that type and to any source
 * not on the battlefield of that type (a spell, an ability's source, a card in another zone), and a source with several types matches when any of
 * them is protected from. Protection from a player is read below (CR 702.16k), and from everything (CR 702.16j) stops every source.
 */
import type { CardType, Color } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { colorsNotInCommanderIdentity } from './commander-colors';
import { controllerOf } from './control';
import { derive } from './derive';
import { manaValueOfCost } from './mana-value';
import { ringBearerSeat } from './ring-bearer';

/** The colors a source has: the object as it is, or as it last existed. Empty for a source the engine knows nothing about. */
export function sourceColors(state: GameState, source: ObjectId | null): readonly Color[] {
  if (source === null) return [];
  const live = state.objects[source];
  if (live !== undefined) return derive(state, live).colors;
  return state.lki[source]?.characteristics.colors ?? [];
}

/**
 * The card types a source has (CR 702.16a): the object as it is, or as it last existed (CR 113.7a), whatever zone it is in: a spell on the stack has the
 * card types of its card, an ability's source is a permanent. Empty for a source the engine knows nothing about.
 */
export function sourceTypes(state: GameState, source: ObjectId | null): readonly CardType[] {
  if (source === null) return [];
  const live = state.objects[source];
  if (live !== undefined) return derive(state, live).types;
  return state.lki[source]?.characteristics.types ?? [];
}

/**
 * The mana value of a source (CR 202.3): the object as it is, or as it last existed (CR 113.7a). A spell on the stack counts the X it was cast with (CR 202.3e), an
 * ability's source is the permanent (or its last-known information), a token has none (0). 0 for a source the engine knows nothing about.
 */
export function sourceManaValue(state: GameState, source: ObjectId | null): number {
  if (source === null) return 0;
  const live = state.objects[source];
  if (live !== undefined) return manaValueOfCost(derive(state, live).manaCost, live);
  const last = state.lki[source];
  return last === undefined ? 0 : manaValueOfCost(last.characteristics.manaCost, last.object);
}

/** The colors `obj` has protection from, as it has them now. Empty for a permanent with none, or an object that is not on the battlefield. */
export function protectedColors(
  state: GameState,
  obj: GameObject,
  /** The source whose own exception (`exceptSource`, D-652: "This effect doesn't remove this Aura") leaves a protection out. */
  source: ObjectId | null = null,
  /** True when the question is whether `source`, an Aura or Equipment, may stay attached to `obj` (CR 704.5m, 704.5n): `keepsAttached` is read only then. */
  attachment = false,
): readonly Color[] {
  if (obj.zone !== 'battlefield') return [];
  const colors: Color[] = [];
  const attached = attachment && source !== null ? state.objects[source] : undefined;
  for (const a of derive(state, obj).abilities) {
    if (a.kind !== 'keyword' || a.keyword.kind !== 'protection') continue;
    if (a.keyword.from === 'color') {
      if (a.keyword.exceptSource !== undefined && a.keyword.exceptSource === source) continue;
      // Benevolent Blessing (CR 702.16c, 702.16d, 613.7e): an Aura or Equipment of the controller of the effect, attached to `obj` since before the effect began, is not removed.
      const keeps = a.keyword.keepsAttached;
      if (
        keeps !== undefined &&
        attached !== undefined &&
        attached.attachedTo === obj.id &&
        attached.timestamp <= keeps.before &&
        controllerOf(state, attached) === keeps.controller
      ) {
        continue;
      }
      colors.push(...a.keyword.colors);
    }
    // CR 903.4f (D-259): printed on the permanent, "your" is its controller. A static grant is resolved to colors as it is applied (`derive-statics.ts`).
    else if (a.keyword.from === 'colorsNotInCommanderIdentity') {
      colors.push(...colorsNotInCommanderIdentity(state, controllerOf(state, obj)));
    }
  }
  return colors;
}

/**
 * The card types `obj` has protection from, as it has them now (D-376, CR 702.16a). Empty for a permanent with none, or an object that is not on the
 * battlefield. "The chosen card type" printed on the permanent is the card type it chose; a static grant is resolved to `cardType` as it is applied
 * (`derive-statics.ts`).
 */
export function protectedTypes(state: GameState, obj: GameObject): readonly CardType[] {
  if (obj.zone !== 'battlefield') return [];
  const types: CardType[] = [];
  for (const a of derive(state, obj).abilities) {
    if (a.kind !== 'keyword' || a.keyword.kind !== 'protection') continue;
    if (a.keyword.from === 'cardType') types.push(...a.keyword.types);
    else if (a.keyword.from === 'chosenCardType' && obj.chosen?.cardType !== undefined) {
      types.push(obj.chosen.cardType);
    }
  }
  return types;
}

/** The subtypes `obj` has protection from, as it has them now (CR 702.16a, 205.3m: protection from a creature type). */
export function protectedSubtypes(state: GameState, obj: GameObject): readonly string[] {
  if (obj.zone !== 'battlefield') return [];
  return derive(state, obj).abilities.flatMap((a) => {
    if (a.kind !== 'keyword' || a.keyword.kind !== 'protection') return [];
    if (a.keyword.from === 'subtype') return a.keyword.subtypes;
    // Printed on the permanent: "the chosen type" is the creature type it chose as it entered (CR 607.2d).
    if (a.keyword.from === 'chosenCreatureType' && obj.chosen?.creatureType !== undefined) {
      return [obj.chosen.creatureType];
    }
    return [];
  });
}

/** The subtypes a source has (CR 702.16a): the object as it is, or as it last existed (CR 113.7a). */
export function sourceSubtypes(state: GameState, source: ObjectId | null): readonly string[] {
  if (source === null) return [];
  const live = state.objects[source];
  if (live !== undefined) return derive(state, live).subtypes;
  return state.lki[source]?.characteristics.subtypes ?? [];
}

/**
 * CR 702.16k: whether the source is an object `seat` controls, or one they own that no other player controls (a card in a hand, a library, a graveyard or exile). The object is read as it
 * is, or as it last was once it has left (CR 113.7a); a source the engine knows nothing about is nobody's.
 */
export function sourceBelongsTo(state: GameState, source: ObjectId | null, seat: SeatId): boolean {
  if (source === null) return false;
  const obj = state.objects[source] ?? state.lki[source]?.object;
  if (obj === undefined) return false;
  return obj.zone === 'battlefield' || obj.zone === 'stack'
    ? controllerOf(state, obj) === seat
    : obj.owner === seat;
}

/** Whether `obj` has protection from a color or a card type the source has (CR 702.16). */
export function hasProtectionFrom(
  state: GameState,
  obj: GameObject,
  source: ObjectId | null,
  /** True when `source` is an Aura or Equipment and the question is whether it may be (or stay) attached to `obj` (`canAttach`). */
  attachment = false,
): boolean {
  // CR 702.16k: protection from a player (Guardian Archon) stops every object that player controls.
  if (
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' &&
        a.keyword.kind === 'protection' &&
        a.keyword.from === 'player' &&
        sourceBelongsTo(state, source, a.keyword.player),
    )
  ) {
    return true;
  }
  // CR 702.16j: protection from everything stops every object, and damage from a source nobody knows.
  if (
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' && a.keyword.kind === 'protection' && a.keyword.from === 'everything',
    )
  ) {
    return true;
  }
  // Emrakul, the World Anew (CR 702.16a, 702.16b): a spell, or a permanent cast that entered this turn.
  if (
    source !== null &&
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' &&
        a.keyword.kind === 'protection' &&
        a.keyword.from === 'spellsAndCastThisTurn',
    ) &&
    isSpellOrCastThisTurn(state, source)
  ) {
    return true;
  }
  const colors = protectedColors(state, obj, source, attachment);
  const types = protectedTypes(state, obj);
  const subtypes = protectedSubtypes(state, obj);
  const fromRingBearer =
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' && a.keyword.kind === 'protection' && a.keyword.from === 'ringBearer',
    );
  // CR 702.16a, 105.2: protection from multicolored stops a source with two or more colors.
  const fromMulticolored =
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' &&
        a.keyword.kind === 'protection' &&
        a.keyword.from === 'multicolored',
    );
  // CR 702.16a, 202.3: protection from sources with a stated mana value.
  const manaValues =
    obj.zone !== 'battlefield'
      ? []
      : derive(state, obj).abilities.flatMap((a) =>
          a.kind === 'keyword' && a.keyword.kind === 'protection' && a.keyword.from === 'manaValue'
            ? [a.keyword]
            : [],
        );
  // CR 702.16a, 105.2c: protection from colorless stops a source with no color (one the engine knows something about).
  const fromColorless =
    obj.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'keyword' && a.keyword.kind === 'protection' && a.keyword.from === 'colorless',
    );
  if (
    !fromColorless &&
    colors.length === 0 &&
    types.length === 0 &&
    subtypes.length === 0 &&
    !fromRingBearer &&
    !fromMulticolored &&
    manaValues.length === 0
  ) {
    return false;
  }
  const sourceObject = source === null ? undefined : state.objects[source];
  return (
    (colors.length > 0 && sourceColors(state, source).some((c) => colors.includes(c))) ||
    (types.length > 0 && sourceTypes(state, source).some((t) => types.includes(t))) ||
    (subtypes.length > 0 && sourceSubtypes(state, source).some((t) => subtypes.includes(t))) ||
    (fromMulticolored && sourceColors(state, source).length >= 2) ||
    (fromColorless &&
      source !== null &&
      (state.objects[source] !== undefined || state.lki[source] !== undefined) &&
      sourceColors(state, source).length === 0) ||
    (source !== null &&
      manaValues.some((m) => {
        const mv = sourceManaValue(state, source);
        return m.cmp === 'atLeast'
          ? mv >= m.value
          : m.cmp === 'atMost'
            ? mv <= m.value
            : mv === m.value;
      })) ||
    (fromRingBearer && sourceObject !== undefined && ringBearerSeat(state, sourceObject) !== null)
  );
}

/** Whether the source is a spell on the stack, or a permanent that was cast as a spell and entered the battlefield this turn (its `castFrom`; a copy of a spell has none). */
function isSpellOrCastThisTurn(state: GameState, source: ObjectId): boolean {
  const object = state.objects[source];
  if (object === undefined) return false;
  if (object.zone === 'stack') return object.stack?.kind === 'spell';
  return (
    object.zone === 'battlefield' &&
    object.castFrom !== undefined &&
    state.turnLog.entered.some((e) => e.object === source)
  );
}
