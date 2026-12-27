/**
 * Layer 4 (CR 613.1d) from the static abilities of permanents (D-139): "Other creatures you control are Juggernauts in addition to
 * their other creature types" (`setTypes` with named subtypes or card types for a subject) and "This creature has the creature types of
 * the last creature card exiled with it" (`takeFromLinkedExile`). `derive-view.ts` applies the effects returned here with the permanent's
 * timestamp, in order with the continuous effects of resolved spells (CR 613.7).
 *
 * What a subject matches is read from the object after layer 1 and the continuous effects of resolved spells, before the effects of this
 * file (the `view` the caller passes): no effect of these kinds depends on another (CR 613.8; a lord of Goblins that makes a Goblin out
 * of a creature does not make the next lord's subject match: each reads the same view). It must not import `derive`, `derive-view`
 * or `derive-count`: `derive-view` depends on this file. The scan is made once per game state, as `derive-statics.ts` does.
 */

import type { Ability, Condition, ObjectFilter, StaticEffect, StaticSubject } from '../ast/types';
import type { CardType, Color, Supertype } from '../characteristics';
import { isNonCreatureSubtype, type Subtype } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { ObjectId } from '../ids';
import type { ContinuousEffect, GameObject, GameState } from '../state/types';
import { plainConditionHolds } from './condition-reads';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { applyTypeLayer } from './derive-layers';
import { effectsOn } from './effects-on';
import { type FilterSubject, matchesFilterWith } from './filter-match';
import { hasLostAbilities } from './lost-abilities';
import { landLostRulesText } from './lost-abilities-core';
import { manaValueOfCost } from './mana-value';
import { subjectAffects } from './static-subject';
import { textValuesOf } from './text-change';

interface NamedTypes {
  readonly kind: 'named';
  readonly subtypes: readonly Subtype[];
  readonly types: readonly CardType[];
  /** "In addition to its other types" (CR 205.1b); false replaces the card types and the creature types (D-145, CR 205.1a). */
  readonly additive: boolean;
  /** "Enchanted creature is legendary" (On Serra's Wings, CR 205.4a, 613.1d): supertypes added to the object's own. Left out: none. */
  readonly supertypes?: readonly Supertype[];
  /** "... named Legitimate Businessperson" (Witness Protection, CR 612.8): the name the object has instead of its own. Left out: its name stays. */
  readonly name?: string;
}
interface NamedColors {
  readonly kind: 'colors';
  readonly colors: readonly Color[];
}
interface LostTypes {
  readonly kind: 'lose';
  readonly types: readonly CardType[];
}
/** "... lose all creature types" (CR 205.3m): every creature type the object has goes; its card types stay. */
interface LostCreatureTypes {
  readonly kind: 'loseCreatureTypes';
}
interface LinkedTypes {
  readonly kind: 'linked';
  readonly from: ObjectFilter;
  readonly also: readonly Subtype[];
}
interface AllCreatureTypes {
  readonly kind: 'allCreatureTypes';
  readonly scope: 'youControl' | 'youOwn';
}

interface OffBattlefieldTypes {
  readonly kind: 'offBattlefield';
  readonly what: ObjectFilter;
  readonly subtypes: readonly Subtype[];
  readonly types: readonly CardType[];
}

/** "All cards that aren't on the battlefield, spells, and permanents are colorless." (CR 105.2, 613.1e). */
interface EverythingColorless {
  readonly kind: 'colorless';
}

interface PermanentSpellTypes {
  readonly kind: 'permanentSpells';
  readonly types: readonly CardType[];
  /** Only the spells that have all of these card types ("creature spells you control", Biotransference). */
  readonly onlyTypes?: readonly CardType[];
}

/** "... its name and creature type are the last chosen name and creature type." (Psychic Paper): what the permanent chose as it last became attached. */
interface ChosenNameAndType {
  readonly kind: 'chosenNameAndType';
}

interface ChosenCreatureType {
  readonly kind: 'chosenCreatureType';
  readonly alsoCardsAndSpells: boolean;
}

interface TypeSource {
  readonly object: GameObject;
  readonly subject: StaticSubject;
  readonly what:
    | NamedTypes
    | NamedColors
    | LinkedTypes
    | LostTypes
    | LostCreatureTypes
    | AllCreatureTypes
    | OffBattlefieldTypes
    | PermanentSpellTypes
    | EverythingColorless
    | ChosenCreatureType
    | ChosenNameAndType;
  /** "As long as ..." (D-151, Celebration): a condition that reads no characteristic, read each time the effects are looked at (CR 611.3a). */
  readonly condition?: Condition;
  /** The static `animate` this source is the layer 4 part of (CR 613.6): the permanents it applies to are remembered for its parts in layers 6 and 7b. */
  readonly animate?: AnimateStatic;
}

/** "Each ... is a 4/4 Elemental creature in addition to its other types and has ...": one effect of layers 4, 6 and 7b. */
export type AnimateStatic = Extract<StaticEffect, { readonly kind: 'animate' }>;

/**
 * CR 613.6: the permanents each static `animate` began to apply to in layer 4, for each state looked at, under the key of the permanent with the ability and the one affected. The
 * parts of the effect in layers 6 and 7b (`derive-statics.ts`) apply to that same set and do not ask again what the subject matches. A state is never changed in place.
 */
const animated = new WeakMap<GameState, Map<string, Set<AnimateStatic>>>();

function rememberAnimated(
  state: GameState,
  source: ObjectId,
  target: ObjectId,
  animate: AnimateStatic,
): void {
  let perState = animated.get(state);
  if (perState === undefined) {
    perState = new Map();
    animated.set(state, perState);
  }
  const key = `${source}>${target}`;
  const known = perState.get(key);
  if (known === undefined) perState.set(key, new Set([animate]));
  else known.add(animate);
}

/**
 * Whether the static `animate` of `source` began to apply to `target` in layer 4 (CR 613.6). The answer is there once the type line of `target` has been worked out for this
 * state (`typeViewOf`, which the caller asks first).
 */
export function animateAppliesTo(
  state: GameState,
  source: ObjectId,
  target: ObjectId,
  animate: AnimateStatic,
): boolean {
  return animated.get(state)?.get(`${source}>${target}`)?.has(animate) === true;
}

interface Index {
  readonly battlefield: readonly ObjectId[];
  readonly definitions: GameState['definitions'];
  readonly effects: GameState['continuousEffects'];
  readonly sources: readonly TypeSource[];
}

const PERMANENT_TYPES: readonly CardType[] = [
  'artifact',
  'creature',
  'enchantment',
  'planeswalker',
  'battle',
];
const NONE: readonly ContinuousEffect[] = [];
const cache = new WeakMap<object, Index>();

/** The static abilities whose effects apply in layer 4 or 5 only (with `takeFromLinkedExile`, whose layer 7b part goes with it, `derive-statics.ts`), and `animate`. */
const TYPE_AND_COLOR_KINDS: ReadonlySet<StaticEffect['kind']> = new Set<StaticEffect['kind']>([
  'allCreatureTypes',
  'giveChosenCreatureType',
  'giveTypesToCardsOffBattlefield',
  'giveTypesToPermanentSpells',
  'everythingIsColorless',
  'setTypes',
  'loseTypes',
  'setColors',
  'takeFromLinkedExile',
  'animate',
  'nameAndTypeAsChosen',
]);

/**
 * CR 613.6, for a permanent that lost all abilities in layer 6: of the sources it gave from `first` on, keep the static `animate`s (one ability in every layer) and the effects of
 * layers 4 and 5 that no static ability of a later layer with the same subject comes with. The parser stores one printed ability with parts in several layers ("Treasures you
 * control are Equipment ... and have ...", Gemcutter Buccaneer; "Enchanted creature is an Insect artifact creature ... and has indestructible", Darksteel Mutation) as several
 * statics with one subject, and two printed abilities the same way: whether the later parts still apply cannot be told, so such a group stops as a whole (docs/ROADMAP.md).
 */
function keepUnambiguous(
  sources: TypeSource[],
  first: number,
  abilities: readonly Ability[],
): void {
  let at = first;
  for (let i = first; i < sources.length; i++) {
    const source = sources[i];
    if (source === undefined) continue;
    if (source.animate === undefined && !outlivesLossOfAbilities(abilities, source.subject))
      continue;
    sources[at] = source;
    at += 1;
  }
  sources.length = at;
}

/**
 * Whether an effect of layer 4 or 5 with `subject` among a permanent's `abilities` keeps applying once the permanent lost all abilities in layer 6 (CR 613.6): when no static
 * ability of a later layer has the same subject (`keepUnambiguous`). Read for the layer 7b part of `takeFromLinkedExile` too (`derive-statics.ts`).
 */
export function outlivesLossOfAbilities(
  abilities: readonly Ability[],
  subject: StaticSubject,
): boolean {
  const key = JSON.stringify(subject);
  return !abilities.some(
    (a) =>
      a.kind === 'static' &&
      !TYPE_AND_COLOR_KINDS.has(a.static.kind) &&
      'subject' in a.static &&
      JSON.stringify(a.static.subject) === key,
  );
}

function scan(state: GameState): Index {
  const sources: TypeSource[] = [];
  for (const id of state.battlefield) {
    const object = state.objects[id];
    if (object === undefined) continue;
    // CR 613.6: an effect that begins to apply in layer 4 or 5 keeps applying in the later layers, so a permanent that loses its abilities in layer 6 still
    // applies these. Only a loss in an earlier layer stops them: a copy or text-changing effect (layers 1 and 3) already shaped the abilities read here, and a
    // land whose land types were set lost its rules text in layer 4 itself (CR 305.7).
    const lost = landLostRulesText(state, id);
    const abilities = textValuesOf(state, object).abilities;
    const first = sources.length;
    for (const a of abilities) {
      if (a.kind !== 'static') continue;
      const s = a.static;
      const condition = a.condition === undefined ? {} : { condition: a.condition };
      if (s.kind === 'animate') {
        if (lost || (a.functionsIn ?? 'battlefield') !== 'battlefield') continue;
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'named', subtypes: s.subtypes ?? [], types: s.types, additive: true },
          animate: s,
          ...condition,
        });
        continue;
      }
      if (lost) continue;
      if (s.kind === 'allCreatureTypes') {
        sources.push({
          object,
          subject: { kind: 'filter', filter: { types: ['creature'] } },
          what: s,
          ...condition,
        });
      } else if (s.kind === 'giveChosenCreatureType') {
        // CR 613.1d, 607.2d: "Slivers you control ... are the chosen type": the permanents `what` names, and with `alsoCardsAndSpells` the creature spells and cards outside the battlefield.
        sources.push({
          object,
          subject: { kind: 'filter', filter: s.what },
          what: { kind: 'chosenCreatureType', alsoCardsAndSpells: s.alsoCardsAndSpells === true },
          ...condition,
        });
      } else if (s.kind === 'giveTypesToCardsOffBattlefield') {
        // CR 613.1d, 205.1b: "land cards you own that aren't on the battlefield are Deserts in addition to their other types".
        sources.push({
          object,
          subject: { kind: 'filter', filter: s.what },
          what: {
            kind: 'offBattlefield',
            what: s.what,
            subtypes: s.subtypes ?? [],
            types: s.types ?? [],
          },
          ...condition,
        });
      } else if (s.kind === 'everythingIsColorless') {
        sources.push({
          object,
          subject: { kind: 'filter', filter: {} },
          what: { kind: 'colorless' },
          ...condition,
        });
      } else if (s.kind === 'giveTypesToPermanentSpells') {
        // CR 613.1d, 205.1b: "permanent spells you control are enchantments in addition to their other types".
        sources.push({
          object,
          subject: { kind: 'filter', filter: { controller: 'you' } },
          what: {
            kind: 'permanentSpells',
            types: s.types,
            ...(s.onlyTypes === undefined ? {} : { onlyTypes: s.onlyTypes }),
          },
          ...condition,
        });
      } else if (s.kind === 'setTypes' && s.chosenType === undefined && s.loseCreatureTypes) {
        // CR 205.3m, 613.1d (Curse of Conformity): "lose all creature types", layer 4; the types a changeling has (a characteristic-defining ability) go too.
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'loseCreatureTypes' },
          ...condition,
        });
      } else if (s.kind === 'setTypes' && s.chosenType === undefined) {
        sources.push({
          object,
          subject: s.subject,
          what: {
            kind: 'named',
            subtypes: s.subtypes ?? [],
            types: s.types ?? [],
            additive: s.additive === true,
            ...(s.supertypes === undefined ? {} : { supertypes: s.supertypes }),
            ...(s.name === undefined ? {} : { name: s.name }),
          },
          ...condition,
        });
      } else if (s.kind === 'nameAndTypeAsChosen') {
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'chosenNameAndType' },
          ...condition,
        });
      } else if (s.kind === 'loseTypes') {
        // CR 613.1d, 205.1a (D-229): "~ isn't a creature", layer 4, with a condition that reads no characteristic.
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'lose', types: s.types },
          ...condition,
        });
      } else if (s.kind === 'setColors') {
        // CR 613.1e (D-145): "Enchanted creature is a green Elk creature": layer 5, read with the types.
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'colors', colors: s.colors },
          ...condition,
        });
      } else if (s.kind === 'takeFromLinkedExile') {
        sources.push({
          object,
          subject: s.subject,
          what: { kind: 'linked', from: s.from, also: s.alsoSubtypes ?? [] },
        });
      }
    }
    if (!lost && sources.length > first && hasLostAbilities(state, id)) {
      keepUnambiguous(sources, first, abilities);
    }
  }
  return {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    sources,
  };
}

function indexOf(state: GameState): Index {
  const hit = cache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit;
  }
  const fresh = scan(state);
  cache.set(state.objects, fresh);
  return fresh;
}

/**
 * CR 607.2a (D-139): the last card, in the order they were exiled, among the cards `source` exiled with a linked ability that are still in
 * exile and that the filter matches, read by what is printed on the card (it is in exile: no layer but a copy effect changes a card
 * there). Null when there is none.
 */
/** Every card the permanent exiled with its linked ability that is still in exile and that the filter describes (CR 607.2a), in the order they were exiled. */
export function linkedCardsOf(
  state: GameState,
  source: GameObject,
  from: ObjectFilter,
): GameObject[] {
  const out: GameObject[] = [];
  for (const id of source.linkedExile ?? []) {
    const card = state.objects[id];
    if (card?.zone !== 'exile') continue;
    const c = copiableValues(state, card).characteristics;
    const view: FilterSubject = {
      types: c.types,
      supertypes: c.supertypes,
      subtypes: c.subtypes,
      colors: c.colors,
    };
    if (
      matchesFilterWith(
        state,
        card,
        () => view,
        { ...from, zone: 'exile' },
        { controller: controllerOf(state, source), source: source.id },
      )
    ) {
      out.push(card);
    }
  }
  return out;
}

/**
 * Every card the permanent exiled with its Delve ability as it was cast that is still in exile and that the filter describes (CR 702.66a, 607.2a: "a creature card with flying was exiled with
 * this creature's delve ability"), read as printed, in the order they were exiled. A card that has left exile is a new object (CR 400.7) and no longer one of them.
 */
export function delvedCardsOf(
  state: GameState,
  source: GameObject,
  from: ObjectFilter,
): GameObject[] {
  const out: GameObject[] = [];
  for (const id of source.delveExiled ?? []) {
    const card = state.objects[id];
    if (card?.zone !== 'exile') continue;
    const c = copiableValues(state, card).characteristics;
    const view: FilterSubject = {
      types: c.types,
      supertypes: c.supertypes,
      subtypes: c.subtypes,
      colors: c.colors,
    };
    if (
      matchesFilterWith(
        state,
        card,
        () => view,
        { ...from, zone: 'exile' },
        { controller: controllerOf(state, source), source: source.id },
      )
    ) {
      out.push(card);
    }
  }
  return out;
}

/**
 * Every card in exile, whoever owns it, that has a counter of the kind `counter` on it and that the filter describes, read as printed (CR 613.1f, 122.1): "all cards in exile with brain
 * counters on them" (Rex, Cyber-Hound), in the order the objects were put there.
 */
export function exiledWithCounterCardsOf(
  state: GameState,
  source: GameObject,
  counter: string,
  from: ObjectFilter,
  youOwn = false,
): GameObject[] {
  const out: GameObject[] = [];
  for (const card of Object.values(state.objects)) {
    if (card === undefined || card.zone !== 'exile' || (card.counters[counter] ?? 0) <= 0) continue;
    // CR 108.3, 109.5 (Mairsil): "cards you own", "you" the controller of the permanent with the ability.
    if (youOwn && card.owner !== controllerOf(state, source)) continue;
    const c = copiableValues(state, card).characteristics;
    const view: FilterSubject = {
      types: c.types,
      supertypes: c.supertypes,
      subtypes: c.subtypes,
      colors: c.colors,
    };
    if (
      matchesFilterWith(
        state,
        card,
        () => view,
        { ...from, zone: 'exile' },
        { controller: controllerOf(state, source), source: source.id },
      )
    ) {
      out.push(card);
    }
  }
  return out;
}

/**
 * Every permanent on the battlefield, whoever controls it, other than `source`, that the filter describes as it is now (its types, subtypes and colors after layers 4 and 5, CR 613.1d, as `viewOf` reads them: this file does not import `derive-view`),
 * in battlefield order: "all lands on the battlefield" (Manascape Refractor, CR 613.1f).
 */
export function battlefieldPermanentsOf(
  state: GameState,
  source: GameObject,
  from: ObjectFilter,
  viewOf: (permanent: GameObject) => FilterSubject,
): GameObject[] {
  const out: GameObject[] = [];
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined || permanent.id === source.id) continue;
    if (
      matchesFilterWith(
        state,
        permanent,
        () => viewOf(permanent),
        { ...from, zone: 'battlefield' },
        { controller: controllerOf(state, source), source: source.id },
      )
    ) {
      out.push(permanent);
    }
  }
  return out;
}

/**
 * Every card in the graveyard of the controller of `source` that the filter describes, read as printed (CR 404.1, 613.1f); Trazyn the Infinite. With `allGraveyards` the cards of every
 * seat's graveyard, in seat order (Necrotic Ooze).
 */
export function graveyardCardsOf(
  state: GameState,
  source: GameObject,
  from: ObjectFilter,
  allGraveyards = false,
): GameObject[] {
  const out: GameObject[] = [];
  const owner = controllerOf(state, source);
  const seats = allGraveyards ? state.seats : [state.seats[owner]];
  for (const seat of seats) {
    for (const id of seat?.graveyard ?? []) {
      const card = state.objects[id];
      if (card === undefined) continue;
      const c = copiableValues(state, card).characteristics;
      const view: FilterSubject = {
        types: c.types,
        supertypes: c.supertypes,
        subtypes: c.subtypes,
        colors: c.colors,
      };
      if (
        matchesFilterWith(
          state,
          card,
          () => view,
          { ...from, zone: 'graveyard' },
          { controller: owner, source: source.id },
        )
      ) {
        out.push(card);
      }
    }
  }
  return out;
}

export function linkedCardOf(
  state: GameState,
  source: GameObject,
  from: ObjectFilter,
): GameObject | null {
  // "Last" is by timestamp (CR 607.2a, 712.21b): the two cards of an exiled melded permanent are listed in the order they were put in, but the player who exiled it
  // chose which has the later timestamp. The sort is stable, so cards with the same timestamp keep the order they were remembered in.
  const ids = [...(source.linkedExile ?? [])]
    .map((id, index) => ({ id, index, stamp: state.objects[id]?.timestamp ?? 0 }))
    .sort((a, b) => a.stamp - b.stamp || a.index - b.index)
    .map((entry) => entry.id);
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const card = state.objects[ids[i] as ObjectId];
    if (card?.zone !== 'exile') continue;
    const c = copiableValues(state, card).characteristics;
    const view: FilterSubject = {
      types: c.types,
      supertypes: c.supertypes,
      subtypes: c.subtypes,
      colors: c.colors,
    };
    // The filter describes the card (a "creature card"); where it is and whose it is are the link's.
    if (
      matchesFilterWith(
        state,
        card,
        () => view,
        { ...from, zone: 'exile' },
        {
          controller: controllerOf(state, source),
          source: source.id,
        },
      )
    ) {
      return card;
    }
  }
  return null;
}

/**
 * The card on top of the library of the controller of `source` when `card` describes it (issue 144, CR 401.5, 613.1f: "As long as the top card of your library is a Goblin card"),
 * read by what is printed on it (it is in a library: no layer but a copy effect changes it there). Null when the library is empty or the top card does not match.
 */
export function topCardOf(
  state: GameState,
  source: GameObject,
  card: ObjectFilter,
): GameObject | null {
  const owner = controllerOf(state, source);
  const topId = state.seats[owner]?.library[0];
  const top = topId === undefined ? undefined : state.objects[topId];
  if (top === undefined) return null;
  const c = copiableValues(state, top).characteristics;
  const view: FilterSubject = {
    types: c.types,
    supertypes: c.supertypes,
    subtypes: c.subtypes,
    colors: c.colors,
  };
  // The filter describes the card (a "Goblin card"); where it is and whose it is are the library's.
  const matches = matchesFilterWith(
    state,
    top,
    () => view,
    { ...card, zone: 'library' },
    { controller: owner, source: source.id },
  );
  return matches ? top : null;
}

/** The creature types printed on a card (CR 205.3m): its subtypes that are not those of another card type. */
function creatureTypesOf(state: GameState, card: GameObject): readonly Subtype[] {
  return copiableValues(state, card).characteristics.subtypes.filter(
    (t) => !isNonCreatureSubtype(t),
  );
}

/**
 * The card types of a permanent after layer 1 and the effects of resolved spells and abilities, before any static type effect: the first pass the groups of `groupTypeEffects` are
 * matched against (CR 613.8), which a condition that counts permanents by card type reads, so it cannot depend on the effect it conditions.
 */
function firstPassTypesOf(state: GameState): (obj: GameObject) => readonly CardType[] {
  return (obj) => {
    const c = copiableValues(state, obj).characteristics;
    return applyTypeLayer({ types: c.types, subtypes: c.subtypes }, effectsOn(state, obj.id), false)
      .types;
  };
}

/**
 * The layer 4 effects the static abilities of the battlefield have on `target`, whose characteristics after layer 1 and the effects of
 * resolved spells are `view`: one synthetic continuous effect each, with the timestamp of its permanent (CR 613.7a). Usually none.
 */
export function groupTypeEffects(
  state: GameState,
  target: GameObject,
  view: FilterSubject,
): readonly ContinuousEffect[] {
  const { sources } = indexOf(state);
  if (sources.length === 0) return NONE;
  // CR 202.3: a group of an `animate` may name a mana value ("with mana value 4 or greater"), which no layer 4 to 7 effect changes: read from the mana cost when asked.
  const seen: FilterSubject = sources.some((s) => s.animate !== undefined)
    ? {
        ...view,
        get manaValue() {
          return manaValueOfCost(copiableValues(state, target).characteristics.manaCost, target);
        },
      }
    : view;
  const out: ContinuousEffect[] = [];
  for (const [i, src] of sources.entries()) {
    if (src.what.kind === 'allCreatureTypes') {
      if (!view.types.includes('creature')) continue;
      const you = controllerOf(state, src.object);
      const applies =
        src.what.scope === 'youControl'
          ? (target.zone === 'battlefield' ||
              (target.zone === 'stack' && target.stack?.kind === 'spell')) &&
            controllerOf(state, target) === you
          : target.zone !== 'battlefield' && target.card !== null && target.owner === you;
      if (!applies) continue;
    } else if (src.what.kind === 'offBattlefield') {
      // CR 613.1d: the cards its controller owns outside the battlefield (a spell on the stack is not a card there, CR 108.1) that the filter names as they are.
      if (target.zone === 'battlefield' || target.zone === 'stack' || target.card === null)
        continue;
      if (target.owner !== controllerOf(state, src.object)) continue;
      // The filter names what the cards are; whose they are was settled by the owner test above (`controller: 'you'` is "you own").
      const { controller: _you, ...what } = src.what.what;
      if (
        !matchesFilterWith(
          state,
          target,
          () => view,
          { ...what, zone: target.zone },
          { controller: target.owner, source: src.object.id },
        )
      ) {
        continue;
      }
    } else if (src.what.kind === 'colorless') {
      // CR 105.2: every card, spell and permanent; nothing to test.
    } else if (src.what.kind === 'permanentSpells') {
      // CR 110.4a, 205.1b: a permanent spell is an artifact, creature, enchantment, planeswalker or battle spell; its controller is the player who cast it.
      if (target.zone !== 'stack' || target.stack?.kind !== 'spell') continue;
      if (controllerOf(state, target) !== controllerOf(state, src.object)) continue;
      if (!view.types.some((t) => PERMANENT_TYPES.includes(t))) continue;
      if (!(src.what.onlyTypes ?? []).every((t) => view.types.includes(t))) continue;
    } else if (src.what.kind === 'chosenCreatureType') {
      // CR 607.2d: what the permanent chose as it entered; it chose none: nothing to give.
      if (src.object.chosen?.creatureType === undefined) continue;
      const you = controllerOf(state, src.object);
      const onBattlefield =
        target.zone === 'battlefield' &&
        subjectAffects(state, src.object, src.subject, target, view);
      // CR 205.3m, 702.73a: the creature spells its controller controls and the creature cards it owns outside the battlefield, in every zone (as Changeling works).
      const elsewhere =
        src.what.alsoCardsAndSpells &&
        view.types.includes('creature') &&
        ((target.zone === 'stack' &&
          target.stack?.kind === 'spell' &&
          controllerOf(state, target) === you) ||
          (target.zone !== 'battlefield' && target.card !== null && target.owner === you));
      if (!onBattlefield && !elsewhere) continue;
    } else if (
      target.zone !== 'battlefield' ||
      !subjectAffects(
        state,
        src.object,
        src.subject,
        target,
        src.animate === undefined ? view : seen,
      )
    )
      continue;
    if (
      src.condition !== undefined &&
      !plainConditionHolds(
        state,
        src.condition,
        controllerOf(state, src.object),
        src.object,
        firstPassTypesOf(state),
      )
    ) {
      continue;
    }
    if (src.animate !== undefined) rememberAnimated(state, src.object.id, target.id, src.animate);
    const base = {
      id: `static:${src.object.id}:types:${i}`,
      timestamp: src.object.timestamp,
      objects: [target.id],
      until: 'permanent' as const,
    };
    if (src.what.kind === 'offBattlefield') {
      out.push({
        ...base,
        change: {
          kind: 'setTypes',
          additive: true,
          ...(src.what.subtypes.length === 0 ? {} : { subtypes: src.what.subtypes }),
          ...(src.what.types.length === 0 ? {} : { types: src.what.types }),
        },
      });
      continue;
    }
    if (src.what.kind === 'colorless') {
      out.push({ ...base, change: { kind: 'setColors', colors: [] } });
      continue;
    }
    if (src.what.kind === 'permanentSpells') {
      out.push({ ...base, change: { kind: 'setTypes', additive: true, types: src.what.types } });
      continue;
    }
    if (src.what.kind === 'named') {
      out.push({
        ...base,
        change: {
          kind: 'setTypes',
          ...(src.what.additive ? { additive: true as const } : {}),
          ...(src.what.subtypes.length === 0 ? {} : { subtypes: src.what.subtypes }),
          ...(src.what.types.length === 0 ? {} : { types: src.what.types }),
          ...(src.what.supertypes === undefined ? {} : { supertypes: src.what.supertypes }),
          ...(src.what.name === undefined ? {} : { name: src.what.name }),
        },
      });
      continue;
    }
    if (src.what.kind === 'lose') {
      out.push({ ...base, change: { kind: 'setTypes', remove: src.what.types } });
      continue;
    }
    if (src.what.kind === 'loseCreatureTypes') {
      out.push({ ...base, change: { kind: 'setTypes', loseCreatureTypes: true } });
      continue;
    }
    if (src.what.kind === 'colors') {
      out.push({ ...base, change: { kind: 'setColors', colors: src.what.colors } });
      continue;
    }
    if (src.what.kind === 'allCreatureTypes') {
      out.push({ ...base, change: { kind: 'setTypes', subtypes: CREATURE_TYPES, additive: true } });
      continue;
    }
    if (src.what.kind === 'chosenNameAndType') {
      // CR 612.8, 613.1c, 205.1a (Psychic Paper): the name it chose replaces the object's names (layer 3, read with these layer 4 effects by `nameSetBy`), and the creature type it
      // chose replaces its creature types (layer 4). CR 607.2d: nothing chosen, nothing changes.
      const { cardName, creatureType } = src.object.chosen ?? {};
      if (cardName === undefined && creatureType === undefined) continue;
      out.push({
        ...base,
        change: {
          kind: 'setTypes',
          ...(creatureType === undefined ? {} : { subtypes: [creatureType] }),
          ...(cardName === undefined ? {} : { name: cardName }),
        },
      });
      continue;
    }
    if (src.what.kind === 'chosenCreatureType') {
      const chosen = src.object.chosen?.creatureType;
      if (chosen === undefined) continue;
      out.push({ ...base, change: { kind: 'setTypes', subtypes: [chosen], additive: true } });
      continue;
    }
    const card = linkedCardOf(state, src.object, src.what.from);
    if (card === null) continue;
    // CR 205.1a: the creature types of the card replace the creature types the permanent has; "It's still a Shapeshifter".
    out.push({
      ...base,
      change: {
        kind: 'setTypes',
        subtypes: [...new Set([...creatureTypesOf(state, card), ...src.what.also])],
      },
    });
  }
  return out;
}
