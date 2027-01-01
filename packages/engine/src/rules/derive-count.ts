/**
 * Counting inside `derive` (D-115): the amount of a static ability ("Equipped creature gets +1/+1 for
 * each artifact you control", CR 611.3a: it follows the board) and of a characteristic-defining ability
 * ("~'s power and toughness are each equal to the number of cards in your hand", CR 604.3, 613.4a).
 *
 * The count is over the objects in the filter's zone (the battlefield unless it says otherwise) that
 * match it, read through `typeViewOf` (derive-view.ts): their types, subtypes, colors, controller, tapped
 * status and zone after layers 1, 4 and 5, and nothing of layer 7. That is the whole dependency rule here
 * (CR 613.8a: an effect depends on another when applying the other would change what it applies to or
 * what it does): an amount that counts creatures is a layer 7 effect and the effects that decide what is
 * a creature are in layer 4, which is applied first, so no count reads a result of layer 7 of any object,
 * its own included, and counting cannot loop. A count that read power or toughness would (a creature
 * counting creatures with power 3 or more while it sets its own power), and `validateCard` refuses a
 * filter with `power` or `toughness` here.
 *
 * It must not import `derive`: `derive` depends on this file.
 */
import type { Ability, DefinedPtAmount, Keyword, ObjectFilter, StaticPtAmount } from '../ast/types';
import { type CardType, type Color, isPermanentType } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { SeatId } from '../ids';
import { manaValue } from '../mana';
import { definitionOf, getSeat, objectsInZone, opponentsOf } from '../state/ops';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { chosenOf, sameCreatureType } from './chosen';
import { lifeBelowHalfStarting } from './condition-reads';
import { controllerOf } from './control';
import { countersOfKind } from './counters-of-kind';
import { basePtOf } from './derive-layers';
import { typeViewOf } from './derive-view';
import { devotionOf } from './devotion';
import { effectsOn } from './effects-on';
import { type FilterSubject, matchesFilterWith } from './filter-match';
import { hasLostAbilities } from './lost-abilities';
import { cardsOf } from './melded';
import { partySizeOf } from './party';
import { textValuesOf } from './text-change';

/**
 * How many objects in the filter's zone match it, for an ability whose source is `source`: "you" is
 * the controller of the source (the owner for a card outside the battlefield and the stack, CR 108.4,
 * 109.5) and "other" leaves out the source.
 */
export function countForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
  keywordsOf?: KeywordsOf,
): number {
  let byFilter = counts.get(state);
  if (byFilter === undefined) {
    byFilter = new WeakMap();
    counts.set(state, byFilter);
  }
  let bySource = byFilter.get(filter);
  if (bySource === undefined) {
    bySource = new WeakMap();
    byFilter.set(filter, bySource);
  }
  let count = bySource.get(source);
  if (count === undefined) {
    count = countFresh(state, filter, source, keywordsOf);
    bySource.set(source, count);
  }
  return count;
}

/**
 * The same amount is read for every permanent a static ability is worked out for (and by every ability that counts the same thing), so
 * the count is kept for the triple (state, filter, source) by the identity of all three: a new state, or a filter or source object that is
 * not the same one, asks again, and a state is never changed in place.
 */
const counts = new WeakMap<GameState, WeakMap<ObjectFilter, WeakMap<GameObject, number>>>();

/** What a count that names a keyword reads of the objects it counts: the keywords they have after layer 6 (D-149). */
export type KeywordsOf = (obj: GameObject) => readonly Keyword['kind'][];

function namesKeywords(f: ObjectFilter): boolean {
  return (
    f.keywords !== undefined ||
    f.notKeywords !== undefined ||
    f.notLandwalks !== undefined ||
    (f.anyOf?.some(namesKeywords) ?? false)
  );
}

function readsBasePt(f: ObjectFilter): boolean {
  return (
    f.basePowerOrToughnessIs !== undefined ||
    f.basePowerIs !== undefined ||
    (f.anyOf?.some(readsBasePt) ?? false)
  );
}

/**
 * CR 208.4b, 613.8 ("creatures you control with base power or toughness 1"): the base power and toughness of an object a "+N/+N" count looks at, which layer 7b leaves. They are
 * worked out from the object's printed (or copied) values, the characteristic-defining ability that gives a `*` (layer 7a) and the effects that set them (layer 7b, resolved spells'
 * and abilities'), and without the static abilities of other permanents, which would need this same count (a static "base power and toughness" of another permanent is not seen).
 * Null for what is not a creature on the battlefield.
 */
function basePtForCount(
  state: GameState,
  obj: GameObject,
  view: FilterSubject,
): { readonly power: number | null; readonly toughness: number | null } {
  if (obj.zone === 'battlefield' && !view.types.includes('creature')) {
    return { power: null, toughness: null };
  }
  const values = textValuesOf(state, obj);
  const defined = characteristicPtOf(state, obj, values.abilities);
  const printed = values.characteristics;
  const num = (v: number | '*' | null, own: number | null | undefined): number | null =>
    v === '*' ? (own ?? 0) : v;
  const ptBase = {
    power: defined?.power ?? num(printed.power, defined?.power),
    toughness: defined?.toughness ?? num(printed.toughness, defined?.toughness),
  };
  // CR 604.3a, 613.4b: a power and toughness ability a resolved effect gave applies in layer 7b, unless a later "loses all abilities" effect took it away (as with the
  // static abilities of other permanents, a "loses all abilities" of an Aura is not seen here).
  const effects = effectsOn(state, obj.id);
  return basePtOf(
    ptBase,
    grantedPtSets(
      state,
      obj,
      effects,
      (_, at) => !effects.some((e) => e.change.kind === 'loseAllAbilities' && e.timestamp > at),
    ),
  );
}

/** The context a count reads an object with: "you" is the controller of `source`, and `source` is what "other" leaves out. */
/** The seat the source attacks (or attacked before it left combat), as `{ defendingPlayer }`; empty when it attacks nobody, so no permanent is the defending player's. */
function defendingSeatOf(state: GameState, source: GameObject): { defendingPlayer?: SeatId } {
  const entry = state.combat?.attackers.find((a) => a.object === source.id);
  if (entry === undefined) return {};
  const seat = entry.target.kind === 'player' ? entry.target.seat : entry.defender;
  return seat === undefined || state.seats[seat]?.hasLost === true ? {} : { defendingPlayer: seat };
}

function countContext(state: GameState, filter: ObjectFilter, source: GameObject) {
  const chosen = chosenOf(state, source.id);
  return {
    controller: controllerOf(state, source),
    source: source.id,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
    // D-422: the Auras attached to a permanent, and the permanent an Aura is attached to, as layers 1, 4 and 5 leave them.
    describeOther: (other: GameObject) => typeViewOf(state, other),
    // CR 508.5 (Bouncing Beebles): "defending player controls an artifact", the player the source attacks, read from the combat record (not from `derive`).
    ...(filter.controller === 'defendingPlayer' ? defendingSeatOf(state, source) : {}),
    // CR 506.4, 615.1 (Sanwell, Avenger Ace): "an artifact creature you control is attacking", read where the damage would be dealt (`validateCard` allows `attacking` in no other static condition).
    ...(filter.attacking === true
      ? { attackers: (state.combat?.attackers ?? []).map((a) => a.object) }
      : {}),
  };
}

/** Whether one object is counted by the filter, read as a count reads (layers 1, 4 and 5, and the keywords after layer 6 or the base values only where the filter names them). */
function countsObject(
  state: GameState,
  obj: GameObject,
  filter: ObjectFilter,
  ctx: ReturnType<typeof countContext>,
  keywordsOf: KeywordsOf | undefined,
): boolean {
  // D-149: the keywords the object has after layer 6, only where the filter names one (the view keeps its mana value read lazily).
  const view = (): FilterSubject => {
    const typed = typeViewOf(state, obj);
    // CR 208.4b: only a count that says "with base power N" or "with base power or toughness N" reads the base values.
    const based = !readsBasePt(filter)
      ? typed
      : (() => {
          const base = basePtForCount(state, obj, typed);
          return Object.create(typed, {
            basePower: { value: base.power, enumerable: true },
            baseToughness: { value: base.toughness, enumerable: true },
          }) as FilterSubject;
        })();
    return keywordsOf === undefined || !namesKeywords(filter)
      ? based
      : Object.create(based, { keywords: { value: keywordsOf(obj), enumerable: true } });
  };
  return matchesFilterWith(state, obj, view, filter, ctx);
}

function countFresh(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
  keywordsOf: KeywordsOf | undefined,
): number {
  const zone = filter.zone ?? (filter.stackKind ? 'stack' : 'battlefield');
  const ctx = countContext(state, filter, source);
  let total = 0;
  for (const id of objectsInZone(state, zone)) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    if (countsObject(state, obj, filter, ctx, keywordsOf)) total += 1;
  }
  return total;
}

/** A filter with its `other` taken off, kept by identity so the count of `countForSource` stays cached for it. */
const withoutOther = new WeakMap<ObjectFilter, ObjectFilter>();

/**
 * CR 613.4c, 611.3a (Heroes' Podium, "Each legendary creature you control gets +1/+1 for each other legendary creature you control"): "other" in an amount a static ability counts for the
 * permanent it is applied to means other than that permanent, the one the bonus goes to, not other than the permanent with the ability. For the permanent that has the ability itself
 * (`~ gets +1/+1 for each other creature`) the two are the same, and so the plain count is used. Otherwise the count leaves out `recipient` and counts the source if it matches.
 */
function countForRecipient(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
  recipient: GameObject,
  keywordsOf?: KeywordsOf,
): number {
  if (filter.other !== true || recipient.id === source.id) {
    return countForSource(state, filter, source, keywordsOf);
  }
  let plain = withoutOther.get(filter);
  if (plain === undefined) {
    const { other: _other, ...rest } = filter;
    plain = rest;
    withoutOther.set(filter, plain);
  }
  const zone = plain.zone ?? (plain.stackKind ? 'stack' : 'battlefield');
  // The plain count of `countForSource` already leaves the source out only through `other`, which `plain` has not, so it counts the source and the recipient when they match.
  const ctx = countContext(state, plain, source);
  const all = countForSource(state, plain, source, keywordsOf);
  const recipientCounted =
    recipient.zone === zone && countsObject(state, recipient, plain, ctx, keywordsOf);
  return all - (recipientCounted ? 1 : 0);
}

/**
 * CR 700.8: the number of creatures in the party of the controller of `source`, read through `typeViewOf` like a count (layers 1, 4 and 5 and nothing of layer 7), so a
 * characteristic-defining ability that counts it cannot loop (CR 613.8).
 */
export function partySizeForSource(state: GameState, source: GameObject): number {
  const you = controllerOf(state, source);
  const creatures: (readonly string[])[] = [];
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== you) continue;
    const view = typeViewOf(state, obj);
    if (view.types.includes('creature')) creatures.push(view.subtypes);
  }
  return partySizeOf(creatures);
}

/**
 * CR 105.2 (D-179): "the number of colors among permanents you control": how many of the five colors the objects the filter matches have between
 * them, each once; colorless is no color. Read through `typeViewOf` like a count, so it follows layers 1, 4 and 5 and nothing of layer 7.
 */
export function colorsAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
): number {
  return colorSetAmongForSource(state, filter, source).size;
}

/**
 * CR 105.2, 106.1b ("Add one mana of any color among ..."): the colors the objects the filter matches have between them, in any zone the filter names (the battlefield when
 * it names none); colorless is no color. The same read as `colorsAmongForSource`, which counts them.
 */
export function colorSetAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
): Set<Color> {
  const zone = filter.zone ?? 'battlefield';
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    linkedExile: source.linkedExile ?? [],
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  const seen = new Set<Color>();
  for (const id of objectsInZone(state, zone)) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    for (const color of view.colors) seen.add(color);
  }
  return seen;
}

/**
 * CR 205.2a: "the number of card types among cards in your graveyard": how many card types the objects the filter matches have between them, each once (a supertype or
 * a subtype is no card type). Read through `typeViewOf` like a count; the cards of a graveyard or exile have no effect of layers 1, 4 or 5 on them, and nothing of layer 7 is read.
 */
export function cardTypesAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
  permanentOnly = false,
): number {
  const zone = filter.zone ?? 'graveyard';
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    linkedExile: source.linkedExile ?? [],
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  const seen = new Set<string>();
  for (const id of objectsInZone(state, zone)) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    for (const type of view.types) {
      if (!permanentOnly || isPermanentType(type)) seen.add(type);
    }
  }
  return seen.size;
}

/**
 * CR 903.3, 202.3 (D-145): "the greatest mana value among your commanders": the printed mana value of each of the seat's commander cards
 * (the front face of a double-faced card, CR 712.8a, 202.3b), the largest of them; 0 with no commander. It reads the card, not the
 * permanent: no layer can change it, which keeps layer 7 free of loops (CR 613.8).
 */
export function commandersManaValue(
  state: GameState,
  seat: GameObject['controller'],
  zones?: readonly ('battlefield' | 'command')[],
): number {
  return Math.max(0, ...commanderManaValues(state, seat, zones));
}

/**
 * CR 903.3, 202.3 (Command Chair): "the greatest mana value among commanders you control": the printed mana value of each commander (of any player) that is a permanent `seat` controls
 * now, the largest of them; 0 with none. Control is read with `controllerOf` (CR 613.1b: a control-changing effect counts), so a commander in the command zone, the graveyard or under
 * another player's control does not count.
 */
export function commandersControlledManaValue(
  state: GameState,
  seat: GameObject['controller'],
): number {
  let best = 0;
  for (const owner of state.seats) {
    for (const card of owner.commanders) {
      for (const obj of Object.values(state.objects)) {
        if (obj.zone !== 'battlefield' || !cardsOf(obj).includes(card)) continue;
        if (controllerOf(state, obj) !== seat) continue;
        const cost = definitionOf(state, card).faces[0]?.manaCost ?? null;
        if (cost !== null) best = Math.max(best, manaValue(cost));
      }
    }
  }
  return best;
}

/** The printed mana value of each commander of the seat that is in one of `zones` (any zone when absent), one entry per commander (CR 903.3, 108.3, 202.3). */
export function commanderManaValues(
  state: GameState,
  seat: GameObject['controller'],
  zones?: readonly ('battlefield' | 'command')[],
): number[] {
  const values: number[] = [];
  for (const card of getSeat(state, seat).commanders) {
    // CR 903.3, 108.3 (Visions of Glory): only a commander of the player (a card they own) that is now in one of the zones counts.
    if (
      zones !== undefined &&
      !Object.values(state.objects).some(
        (o) =>
          cardsOf(o).includes(card) &&
          (o.zone === 'battlefield' || o.zone === 'command') &&
          zones.includes(o.zone),
      )
    ) {
      continue;
    }
    const cost = definitionOf(state, card).faces[0]?.manaCost ?? null;
    if (cost !== null) values.push(manaValue(cost));
  }
  return values;
}

/**
 * CR 613.4c, 208.2, 604.3: "the greatest power among creature cards in your graveyard": the largest power the cards of the filter's zone that match it have, 0 with none.
 * The cards are matched through `typeViewOf` like a count (layers 1, 4 and 5). The power read is the printed one, or what the card's own characteristic-defining ability
 * gives a `*` (it works in every zone, CR 604.3): never a layer 7 result of another object, so the amount cannot loop (CR 613.8).
 */
function greatestPrintedPowerFor(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
): number {
  const zone = filter.zone ?? 'graveyard';
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  let best = 0;
  for (const id of objectsInZone(state, zone)) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    const values = textValuesOf(state, obj);
    const printed = values.characteristics.power;
    const power =
      printed === '*'
        ? (characteristicPtOf(state, obj, values.abilities)?.power ?? 0)
        : (printed ?? 0);
    best = Math.max(best, power);
  }
  return best;
}

/**
 * CR 607.2a, 208.1 (Drach'Nyen): "the exiled card's power": the total printed power of the cards the permanent `source` exiled with its linked ability that are still in exile (the
 * total when a copied ability exiled several). A card with no power counts 0; a `*` is what the card's own characteristic-defining ability gives (CR 604.3). `stat` reads the
 * toughness instead, and `creatureCards` leaves out a card that is not a creature card (Phyrexian Ingester).
 */
function linkedExilePowerFor(
  state: GameState,
  source: GameObject,
  stat: 'power' | 'toughness' = 'power',
  creatureCards = false,
): number {
  let total = 0;
  for (const id of source.linkedExile ?? []) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'exile') continue;
    const values = textValuesOf(state, obj);
    if (creatureCards && !values.characteristics.types.includes('creature')) continue;
    const printed = values.characteristics[stat];
    total +=
      printed === '*'
        ? (characteristicPtOf(state, obj, values.abilities)?.[stat] ?? 0)
        : (printed ?? 0);
  }
  return total;
}

/**
 * CR 201.2, 607.2a (Strata Scythe): the permanents of `cardType` named as a card the permanent `source` exiled with its linked ability that is still in exile, 0 with none. The name is the
 * copiable one (layers 1 and 3, never layer 7), so it cannot loop (CR 613.8); a face-down permanent has no name.
 */
function linkedExileNameCountFor(state: GameState, source: GameObject, cardType: CardType): number {
  const names = new Set<string>();
  for (const id of source.linkedExile ?? []) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'exile') continue;
    const name = textValuesOf(state, obj).characteristics.name;
    if (name !== '') names.add(name);
  }
  if (names.size === 0) return 0;
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      names.has(textValuesOf(state, obj).characteristics.name) &&
      typeViewOf(state, obj).types.includes(cardType)
    );
  }).length;
}

/**
 * CR 607.2a, 202.3, 604.3 (Living Lore): "the exiled card's mana value": the total mana value of the cards the permanent `source` exiled with its linked ability that are still in exile (an
 * {X} counts 0 there, CR 202.3e). A permanent outside the battlefield has no link (a new object, CR 400.7), so it reads 0. The mana value is a type-view value (layers 1, 4, 5), never a layer 7
 * one, so the characteristic-defining ability cannot loop (CR 613.8).
 */
function linkedExileManaValueFor(state: GameState, source: GameObject): number {
  let total = 0;
  for (const id of source.linkedExile ?? []) {
    const obj = state.objects[id];
    if (obj === undefined || obj.zone !== 'exile') continue;
    total += typeViewOf(state, obj).manaValue ?? 0;
  }
  return total;
}

/**
 * CR 202.3, 613.4c (Glint Raker): "the greatest mana value among artifacts you control": the largest mana value of the battlefield permanents the filter matches, 0 with none. Read
 * through `typeViewOf` like a count (layers 1, 4 and 5), whose mana value is that of the copiable values (a copy has the copied card's, CR 707.2) and nothing of layer 7.
 */
function greatestManaValueAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
  also?: ObjectFilter,
): number {
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  let best = 0;
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    best = Math.max(best, view.manaValue ?? 0);
  }
  // CR 202.3, 604.3 (Dragon Man): "and noncreature cards in your graveyard": the cards of the other filter in its own zone, read the same way.
  if (also !== undefined) {
    const zone = also.zone ?? 'graveyard';
    for (const id of objectsInZone(state, zone)) {
      const obj = state.objects[id];
      if (obj === undefined) continue;
      const view = typeViewOf(state, obj);
      if (!matchesFilterWith(state, obj, () => view, { ...also, zone }, ctx)) continue;
      best = Math.max(best, view.manaValue ?? 0);
    }
  }
  return best;
}

/**
 * CR 122.1, 604.3 (Toph, the Blind Bandit: "the number of +1/+1 counters on lands you control"): the counters of the kind (every kind when none is named) on the battlefield permanents
 * the filter matches, "you" being the controller of the source, added together. The permanents are matched through layers 1, 4 and 5 (`typeViewOf`); counters belong to no layer, so no
 * count loops (CR 613.8).
 */
export function countersAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  counter: string | undefined,
  source: GameObject,
): number {
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  let total = 0;
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    total += countersOfKind(obj.counters, counter);
  }
  return total;
}

/**
 * CR 201.2, 604.3 (Lt. Arex, Ever-Adapting: "the number of differently named lands you control"): the distinct names of the battlefield permanents the filter matches, "you" being the
 * controller of the source, each name counted once. The permanents are matched and named through layers 1, 4 and 5 (`typeViewOf`: only a copy effect changes a name), so no count loops.
 */
export function differentNamesAmongForSource(
  state: GameState,
  filter: ObjectFilter,
  source: GameObject,
): number {
  const chosen = chosenOf(state, source.id);
  const ctx = {
    controller: controllerOf(state, source),
    source: source.id,
    linkedExile: source.linkedExile ?? [],
    ...(chosen === undefined ? {} : { sourceChosen: chosen }),
  };
  const seen = new Set<string>();
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const view = typeViewOf(state, obj);
    if (!matchesFilterWith(state, obj, () => view, filter, ctx)) continue;
    if (view.name !== undefined && view.name !== '') seen.add(view.name);
  }
  return seen.size;
}

/** CR 903.8 (D-229): the times the commanders of `seat` were cast from the command zone this game, all of them added. */
export function commandersCastCount(state: GameState, seat: GameObject['controller']): number {
  let total = 0;
  for (const card of getSeat(state, seat).commanders) total += state.commanderCasts[card] ?? 0;
  return total;
}

const CREATURE_TYPE_SET: ReadonlySet<string> = new Set(CREATURE_TYPES);

/**
 * CR 205.3m, 702.73a (Coat of Arms): how many creatures other than `recipient` on the battlefield share at least one creature type with it, as they have them after layers 1, 4 and
 * 5 (`typeViewOf`: a changeling has every type, and no count reads layer 7, CR 613.8). Zero when `recipient` is not a creature or has no creature type.
 */
function sharedCreatureTypesCount(state: GameState, recipient: GameObject): number {
  const mine = typeViewOf(state, recipient);
  const types = mine.subtypes.filter((s) => CREATURE_TYPE_SET.has(s));
  if (!mine.types.includes('creature') || types.length === 0) return 0;
  let n = 0;
  for (const id of objectsInZone(state, 'battlefield')) {
    if (id === recipient.id) continue;
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const theirs = typeViewOf(state, obj);
    if (!theirs.types.includes('creature')) continue;
    if (theirs.subtypes.some((s) => types.some((t) => sameCreatureType(s, t)))) n += 1;
  }
  return n;
}

/**
 * CR 201.2, 201.2a (Mirror Box): how many creatures `seat` controls, other than `recipient`, have the name it has, as their names are after layers 1 and 3 (`textValuesOf`) and their
 * types after layers 1, 4 and 5. An object with no name shares a name with nothing.
 */
function sameNameCount(state: GameState, seat: SeatId, recipient: GameObject): number {
  const name = textValuesOf(state, recipient).characteristics.name;
  if (name === '') return 0;
  return objectsInZone(state, 'battlefield').filter((id) => {
    const obj = state.objects[id];
    return (
      id !== recipient.id &&
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      textValuesOf(state, obj).characteristics.name === name &&
      typeViewOf(state, obj).types.includes('creature')
    );
  }).length;
}

/** The greatest number `obj` noted this turn (`notesExiledManaValue`, `rules/exile-notes.ts`): 0 when it noted none (CR 604.3: a characteristic-defining ability works in every zone, and off the battlefield nothing is noted). */
export function greatestNoted(state: GameState, obj: GameObject): number {
  return obj.exileNotes?.turn === state.turn.number ? obj.exileNotes.greatest : 0;
}

/** The number a static ability's or a characteristic-defining ability's amount stands for right now. */
export function staticAmountOf(
  state: GameState,
  amount: StaticPtAmount | DefinedPtAmount,
  source: GameObject,
  /** D-187: the permanent the effect is being applied to, for "for each time it has attacked this turn". */
  recipient: GameObject = source,
  keywordsOf?: KeywordsOf,
): number {
  if (typeof amount === 'number') return amount;
  if (amount.kind === 'devotion')
    return devotionOf(state, controllerOf(state, source), amount.colors);
  // CR 604.3, 119.1 (issue 145, Soul of Eternity): the life total of the controller, as the characteristics are worked out.
  if (amount.kind === 'lifeTotalOf') return getSeat(state, controllerOf(state, source)).life;
  // CR 508.1 (D-187): the times the permanent was declared as an attacker this turn.
  if (amount.kind === 'timesAttacked') {
    return state.turnLog.attacked.filter((id) => id === recipient.id).length;
  }
  // CR 205.3m, 613.4c (Coat of Arms): the other creatures on the battlefield with a creature type the permanent affected has, each counted once.
  if (amount.kind === 'sharedCreatureTypes') return sharedCreatureTypesCount(state, recipient);
  // CR 105.2, 613.4c (Knight of New Alara): the colors the permanent affected has after layers 1, 4 and 5.
  if (amount.kind === 'colorsOfAffected') return typeViewOf(state, recipient).colors.length;
  // CR 201.2, 201.2a (Mirror Box): the other creatures of the controller with the name of the permanent affected.
  if (amount.kind === 'sameNameAsAffected') {
    return sameNameCount(state, controllerOf(state, source), recipient);
  }
  // CR 121.1, 613.4c (issue 128, Knowledge Is Power): the cards the controller has drawn so far this turn.
  if (amount.kind === 'cardsDrawnThisTurn')
    return getSeat(state, controllerOf(state, source)).cardsDrawnThisTurn;
  // CR 119.3, 613.4c (Greven, Predator Captain): the life the controller has lost so far this turn, as the characteristics are worked out.
  if (amount.kind === 'controllerLifeLostThisTurn')
    return getSeat(state, controllerOf(state, source)).lifeLostThisTurn;
  // CR 400.7, 110.2, 613.4c (Kinbinding): the permanents that entered the battlefield under the controller's control this turn, as they were as they entered.
  if (amount.kind === 'enteredThisTurn') {
    const you = controllerOf(state, source);
    return state.turnLog.entered.filter(
      (e) =>
        e.controller === you &&
        (amount.types === undefined || amount.types.every((t) => e.types.includes(t))) &&
        (amount.token === undefined || amount.token === e.token),
    ).length;
  }
  // CR 402.1, 613.4c (Righteous Authority): the cards in the hand of the controller of the permanent each effect affects, one value for each member of a group.
  if (amount.kind === 'affectedControllerHandSize')
    return getSeat(state, controllerOf(state, recipient)).hand.length * (amount.factor ?? 1);
  // CR 106.4 (issue 81, Omnath): the mana in the pool of the controller.
  if (amount.kind === 'unspentMana')
    return getSeat(state, controllerOf(state, source)).manaPool.length;
  // CR 122.1, 613.4c (Call for Unity): the counters of the kind on the permanent that has the ability.
  // Gavel of the Righteous: with no kind named, the counters of every kind on it added together.
  if (amount.kind === 'countersOnSource') return countersOfKind(source.counters, amount.counter);
  // CR 122.1, 613.4c (Clamavus): the counters of the kind on the permanent each effect affects, one value for each creature of the group.
  if (amount.kind === 'countersOnAffected')
    return countersOfKind(recipient.counters, amount.counter) * (amount.negative === true ? -1 : 1);
  // CR 301.5, 613.4c (Bruenor Battlehammer): the Equipment (or Auras) attached to the permanent each effect affects.
  if (amount.kind === 'attachedToAffected') {
    // Read from the battlefield here: `attachmentsOf` sits in a module that imports `derive`, which imports this one.
    const attached = state.battlefield.filter((id) => {
      const o = state.objects[id];
      return (
        o?.attachedTo === recipient.id && typeViewOf(state, o).subtypes.includes(amount.subtype)
      );
    });
    return attached.length * (amount.factor ?? 1);
  }
  // CR 119.1, 102.2, 903.7 (Anya, Merciless Angel): the opponents of the controller below half the starting life total, as the characteristics are worked out.
  if (amount.kind === 'opponentsBelowHalfStartingLife') {
    const you = controllerOf(state, source);
    return (
      opponentsOf(state, you).filter(
        (seat) => !getSeat(state, seat).hasLost && lifeBelowHalfStarting(state, seat),
      ).length * (amount.factor ?? 1)
    );
  }
  // CR 102.2, 102.3, 613.4c (Blazing Sunsteel): the opponents of the controller still in the game, as the characteristics are worked out.
  if (amount.kind === 'opponentCount') {
    return opponentsOf(state, controllerOf(state, source)).length * (amount.factor ?? 1);
  }
  // CR 122.1, 102.2, 613.4c (Mycosynth Fiend): the poison counters the opponents of the controller have between them, as the characteristics are worked out.
  if (amount.kind === 'opponentsPoisonCounters') {
    const you = controllerOf(state, source);
    return (
      opponentsOf(state, you).reduce((sum, seat) => sum + getSeat(state, seat).poison, 0) *
      (amount.factor ?? 1)
    );
  }
  // CR 122.1, 613.4c (Kelsien, the Plague): the experience counters of the controller, as the characteristics are worked out.
  if (amount.kind === 'experienceCounters') {
    return (getSeat(state, controllerOf(state, source)).experience ?? 0) * (amount.factor ?? 1);
  }
  // CR 104.3, 800.4a (Rampant Frogantua): every player who has lost the game, the controller included, as the characteristics are worked out.
  if (amount.kind === 'playersLost')
    return state.seats.filter((seat) => seat.hasLost).length * (amount.factor ?? 1);
  // CR 404.1, 613.4c (Master's Councillors): the graveyards of every player that hold `atLeast` cards or more, as the characteristics are worked out.
  if (amount.kind === 'graveyardsWithAtLeast')
    return (
      state.seats.filter((seat) => seat.graveyard.length >= amount.atLeast).length *
      (amount.factor ?? 1)
    );
  if (amount.kind === 'commanderManaValue')
    return commandersManaValue(state, controllerOf(state, source));
  if (amount.kind === 'commanderCasts')
    return commandersCastCount(state, controllerOf(state, source));
  if (amount.kind === 'partySize') return partySizeForSource(state, source);
  // CR 604.3 (Bell Borca): the greatest number the permanent noted this turn.
  if (amount.kind === 'greatestNoted') return greatestNoted(state, source);
  if (amount.kind === 'colorsAmong') return colorsAmongForSource(state, amount.filter, source);
  if (amount.kind === 'differentNamesAmong')
    return differentNamesAmongForSource(state, amount.filter, source);
  if (amount.kind === 'countersAmong')
    return countersAmongForSource(state, amount.filter, amount.counter, source);
  if (amount.kind === 'greatestPowerAmong')
    return greatestPrintedPowerFor(state, amount.filter, source);
  if (amount.kind === 'linkedExilePower')
    return linkedExilePowerFor(state, source, amount.stat, amount.creatureCards === true);
  if (amount.kind === 'linkedExileNameCount')
    return linkedExileNameCountFor(state, source, amount.cardType);
  if (amount.kind === 'linkedExileManaValue') return linkedExileManaValueFor(state, source);
  if (amount.kind === 'greatestManaValueAmong')
    return greatestManaValueAmongForSource(state, amount.filter, source, amount.also);
  // CR 107.1a (Dark Matter Manipulator): "for every seven cards", the whole groups of `per` objects, the rest dropped.
  if (amount.kind === 'times')
    return (
      amount.factor *
      Math.floor(
        countForRecipient(state, amount.of.filter, source, recipient, keywordsOf) /
          ('per' in amount ? (amount.per ?? 1) : 1),
      )
    );
  // D-131: "the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards".
  // CR 604.3, 208.2a: and "1 plus the number of card types among cards in your opponents' graveyards" (a number, a count of card types).
  if (amount.kind === 'sum') {
    return amount.of.reduce<number>(
      (n, part) =>
        n +
        (typeof part === 'number'
          ? part
          : part.kind === 'cardTypesAmong'
            ? cardTypesAmongForSource(state, part.filter, source, part.permanentOnly === true)
            : countForRecipient(state, part.filter, source, recipient, keywordsOf)),
      0,
    );
  }
  // CR 205.2a, 604.3: the card types among the cards of a zone other than the battlefield.
  if (amount.kind === 'cardTypesAmong')
    return cardTypesAmongForSource(state, amount.filter, source, amount.permanentOnly === true);
  return countForRecipient(state, amount.filter, source, recipient, keywordsOf);
}

/** What the characteristic-defining abilities of an object set: a number for each of power and toughness it defines. */
export interface DefinedPt {
  readonly power: number | null;
  readonly toughness: number | null;
}

/**
 * Layer 7a (CR 613.4a): the power and toughness the object's own characteristic-defining ability sets, or
 * null when it has none that works. It reads the object's copiable abilities (`abilities`: the printed
 * ones, or those a copy effect gave it, CR 604.3a, 707.2) in every zone (CR 604.3: they function
 * everywhere), and the object has none left once it lost all abilities (CR 613.1f, 604.3a: it is an
 * ability like any other). The count is from the object's own point of view: "you" is its controller, or
 * its owner outside the battlefield and the stack. The same ability given by a resolved effect is not
 * characteristic-defining (CR 604.3a): `grantedPtSets` applies it in layer 7b.
 */
export function characteristicPtOf(
  state: GameState,
  obj: GameObject,
  abilities: readonly Ability[],
): DefinedPt | null {
  let power: number | null = null;
  let toughness: number | null = null;
  let found = false;
  for (const a of abilities) {
    // CR 604.3, 613.4a (Grist, the Hunger Tide): "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature ...": the 1/1 of the ability, in every zone but the battlefield.
    if (
      a.kind === 'static' &&
      a.static.kind === 'creatureOffBattlefield' &&
      obj.zone !== 'battlefield'
    ) {
      if (!found && hasLostAbilities(state, obj.id)) return null;
      found = true;
      power = a.static.power;
      toughness = a.static.toughness;
      continue;
    }
    if (a.kind !== 'static' || a.static.kind !== 'characteristicPt') continue;
    if (!found && hasLostAbilities(state, obj.id)) return null;
    found = true;
    if (a.static.power !== undefined) power = staticAmountOf(state, a.static.power, obj);
    if (a.static.toughness !== undefined) {
      toughness = staticAmountOf(state, a.static.toughness, obj);
    }
  }
  return found ? { power, toughness } : null;
}

/** A continuous effect that gives an object a static ability setting its power or toughness ("gains \"This creature's power and toughness are each equal to ...\""). */
function isGrantedPt(e: ContinuousEffect): boolean {
  return (
    e.change.kind === 'grantAbility' &&
    e.change.ability.kind === 'static' &&
    e.change.ability.static.kind === 'characteristicPt'
  );
}

/**
 * Issue 345 (Beorn's Hospitality, Druid Class): CR 604.3a, 613.4b, 613.7a. A static ability that sets power and toughness and that a resolved effect gave the object is not a
 * characteristic-defining ability (it is neither printed, nor given to a token by the effect that made it, nor got from a copy or text-changing effect), so it applies in
 * layer 7b, at the timestamp of the effect that gave it (later than the object's own), among the other effects that set power and toughness. `effects` are the object's
 * continuous effects in timestamp order; the answer is the same list with one `setPt` for each such ability the object still has after layer 6 (`has`: one that a later "loses
 * all abilities" took away sets nothing; one given after such an effect does), the amount worked out now from the board (CR 611.3a). The list itself when there is none.
 */
export function grantedPtSets(
  state: GameState,
  obj: GameObject,
  effects: readonly ContinuousEffect[],
  has: (ability: Ability, timestamp: number) => boolean,
): readonly ContinuousEffect[] {
  if (!effects.some(isGrantedPt)) return effects;
  return effects.map((e) => {
    if (e.change.kind !== 'grantAbility') return e;
    const granted = e.change.ability;
    if (granted.kind !== 'static' || granted.static.kind !== 'characteristicPt') return e;
    if (!has(granted, e.timestamp)) return e;
    const { power, toughness } = granted.static;
    return {
      ...e,
      change: {
        kind: 'setPt',
        power: power === undefined ? null : staticAmountOf(state, power, obj),
        toughness: toughness === undefined ? null : staticAmountOf(state, toughness, obj),
      },
    };
  });
}

/**
 * Whether `abilities` (what an object has after layer 6) still has `ability`, given by an effect: the very ability, or one written the same way (two effects that give the same
 * ability leave it once, `applyAbilityLayer`).
 */
export function stillHas(abilities: readonly Ability[], ability: Ability): boolean {
  if (abilities.includes(ability)) return true;
  const written = JSON.stringify(ability);
  return abilities.some((a) => a.kind === ability.kind && JSON.stringify(a) === written);
}
