/**
 * What a mana ability can make (CR 106, 605.3b): each outcome is a list of mana the player may pick
 * as the ability resolves. A fixed ability has one, a choice of color one per color, a combination
 * ("Add {R}{R}, {R}{W}, or {W}{W}") one per combination, and a "could produce" ability (CR 106.7, D-099)
 * one per type of mana that the permanents it looks at could produce.
 *
 * CR 106.7: "The type of mana a permanent could produce at any time includes any type of mana that an
 * ability of that permanent would produce if the ability were to resolve at that time ... Ignore
 * whether any costs of the ability could or could not be paid." So the tapped state, summoning
 * sickness, a mana cost, a life cost and a restriction on activating (`activateOnlyIf`) of the
 * abilities it looks at do not matter, only what they would make. An ability that looks at other
 * permanents' "could produce" is itself looked at in turn (the example of CR 106.7: an Exotic Orchard
 * that faces a Forest and another Orchard makes {G}, and so does the other Orchard), so the types are
 * the least fixed point of that relation: the types only abilities that name a type make, and what
 * flows from them through "could produce" abilities. Two Orchards with nothing else make nothing.
 * Replacement effects of mana (CR 106.7 "in any possible order") change no mana in this engine.
 */
import type { ManaAbility, ManaProduction } from '../ast/types';
import { COLORS, type Subtype } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { ObjectId } from '../ids';
import type { ManaColor, ManaRestriction, ManaRider } from '../mana/types';
import type { GameObject, GameState } from '../state/types';
import { amountOf, devotionOf } from './amounts';
import { commanderIdentity } from './commander-identity';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { colorSetAmongForSource } from './derive-count';
import { manaMultiplier, multipliedOutcome } from './mana-double';
import { putOwnCounters } from './mana-put-counter';
import { matchesFilter } from './select';

/** The mana types in the order a player is shown them: the five colors, then colorless (CR 106.1b). */
const TYPE_ORDER: readonly ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];

const inTypeOrder = (types: Iterable<ManaColor>): ManaColor[] => {
  const set = new Set(types);
  return TYPE_ORDER.filter((t) => set.has(t));
};

/** A combination in the order of `TYPE_ORDER`, so that two that differ only in order are equal. */
export function canonicalCombination(mana: readonly ManaColor[]): ManaColor[] {
  return [...mana].sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
}

/** Whether two lists of mana are the same mana in any order (CR 106.4: the pool does not order it). */
export function sameCombination(a: readonly ManaColor[], b: readonly ManaColor[]): boolean {
  return (
    a.length === b.length && canonicalCombination(a).join('') === canonicalCombination(b).join('')
  );
}

/**
 * What "Spend this mana only to cast an Angel spell" makes of the mana the ability adds (CR 106.6, D-149): a restriction the payment
 * planner and the pool read; null when the ability has none.
 */
export function spendRestrictionOf(
  ability: ManaAbility,
  source?: {
    readonly chosen?: {
      readonly creatureType?: string;
      readonly color?: string;
      readonly option?: string;
    };
  },
): ManaRestriction | null {
  const only = ability.spendOnly;
  if (only === undefined) return null;
  // Issue 144 (Throne of Eldraine, CR 105.2a, 106.6, 607.2d): "monocolored spells of that color" is the color the source chose as it entered; none chosen, an empty list (no spell matches it).
  if (only.monocoloredChosen === true) {
    const color = source?.chosen?.color;
    return { kind: 'spellMatch', monocolored: color === undefined ? [] : [color] };
  }
  // CR 106.6 (Klauth, Unrivaled Ancient): "Spend this mana only to cast spells": any spell, never an ability.
  if (only.anySpell === true) return { kind: 'spellMatch' };
  // Issue 102 (Lord of the Forsaken, CR 106.6, 601.2a): "Spend this mana only to cast a spell from your graveyard".
  if (only.fromGraveyard === true) return { kind: 'spellMatch', fromGraveyard: true };
  // CR 106.6, 108.3 (Thieving Varmint): "Spend this mana only to cast spells you don't own".
  if (only.notOwned === true) return { kind: 'spellMatch', notOwned: true };
  // CR 106.6, 903.3 (Queen's Diamond): "Spend this mana only to cast your commander".
  if (only.commander === true) return { kind: 'spellMatch', commander: true };
  // CR 105.2b, 106.6 (Obsidian Obelisk): "Spend this mana only to cast a multicolored spell".
  if (only.multicolored === true) return { kind: 'spellMatch', multicolored: true };
  // Issue 115 (Corrupted Crossroads, CR 106.6, 702.114a): "Spend this mana only to cast a spell with devoid".
  if (only.devoid === true) return { kind: 'spellMatch', devoid: true };
  // CR 106.6, 205.4a (Plaza of Heroes): "Spend this mana only to cast a legendary spell".
  if (only.legendary === true) return { kind: 'spellMatch', legendary: true };
  // CR 106.6, 107.3 (Elementalist's Palette): "Spend this mana only on costs that contain {X}".
  if (only.xCost === true) return { kind: 'xCost' };
  // CR 106.6, 701.40b (Overgrown Zealot): "Spend this mana only to turn permanents face up".
  if (only.turnFaceUp === true) return { kind: 'turnFaceUp' };
  // CR 106.6, 116.2h, 702.143a (Niko Defies Destiny): "Spend this mana only to foretell cards or cast spells that have foretell".
  if (only.foretell === true) return { kind: 'foretell' };
  // CR 106.6 (Jegantha, the Wellspring): "This mana can't be spent to pay generic mana costs."
  if (only.notGeneric === true) return { kind: 'notGeneric' };
  // CR 106.6 (Powerstone): "This mana can't be spent to cast a nonartifact spell."
  if (only.noSpellsWithout !== undefined) {
    return { kind: 'noSpellsWithout', types: [...only.noSpellsWithout] };
  }
  // CR 106.6 (issue 345): "Spend this mana only to activate abilities".
  if (only.abilitiesOnly === true) return { kind: 'abilitiesOnly' };
  // Issue 199 (CR 106.6, 607.2d): "of the chosen type" is the creature type the source chose as it entered; none chosen, an empty list (no spell matches it).
  // Eclipsed Realms chooses among named creature types ("choose Elemental, Elf, ..."), an `option` choice that names one all the same (CR 205.3m).
  const option = source?.chosen?.option;
  const chosen =
    source?.chosen?.creatureType ??
    (option !== undefined && (CREATURE_TYPES as readonly string[]).includes(option)
      ? (option as Subtype)
      : undefined);
  const subtypes =
    only.chosenType === true
      ? chosen === undefined
        ? []
        : [chosen]
      : only.subtypes === undefined
        ? undefined
        : [...only.subtypes];
  return {
    kind: 'spellMatch',
    ...(only.types === undefined ? {} : { types: [...only.types] }),
    ...(only.notTypes === undefined ? {} : { notTypes: [...only.notTypes] }),
    ...(subtypes === undefined ? {} : { subtypes }),
    ...(only.typesOrSubtypes === true ? { typesOrSubtypes: true as const } : {}),
    ...(only.orLegendary === true ? { orLegendary: true as const } : {}),
    ...(only.alsoAbilities === true ? { alsoAbilities: true as const } : {}),
    ...(only.alsoAnyAbility === true ? { alsoAnyAbility: true as const } : {}),
    ...(only.qualities === undefined ? {} : { qualities: only.qualities.map((q) => ({ ...q })) }),
    // CR 105.2c, 106.6 (Shrine of the Forsaken Gods): "Spend this mana only to cast colorless spells"; issue 115 (Eldrazi Temple): "colorless Eldrazi spells or ... abilities of
    // colorless Eldrazi", whose abilities are of permanents (CR 109.2).
    ...(only.colorless === true ? { colorless: true as const } : {}),
    ...(only.abilitiesOfPermanents === true ? { abilitiesOfPermanents: true as const } : {}),
  };
}

/** What the mana the ability adds does when it is spent (D-151: "If that mana is spent on a Dragon creature spell, it gains haste"); null when nothing. */
export function spentRiderOf(ability: ManaAbility, source: ObjectId): ManaRider | null {
  const rider = ability.spentRider;
  if (rider === undefined) return null;
  const grants = rider.grants;
  // D-328: "copy that spell": a triggered ability of the permanent that made the mana, which copies the spell the mana is spent on.
  if (typeof grants === 'object' && 'copySpell' in grants) {
    return {
      kind: 'copy',
      newTargets: grants.copySpell,
      ...(rider.orAbility === true ? { orAbility: true as const } : {}),
      source,
      ...riderSpells(rider.spells),
    };
  }
  // Issue 121: "you may exile that spell instead of putting it into its owner's graveyard as it resolves": a triggered ability of the permanent that made the mana.
  if (typeof grants === 'object' && 'exileLinked' in grants) {
    return { kind: 'exileLinked', source, ...riderSpells(rider.spells) };
  }
  // Issue 241: "it enters with a number of additional +1/+1 counters on it equal to the number of times it's been cast from the command zone": no trigger, the spell carries it.
  if (typeof grants === 'object' && 'countersCommanderCasts' in grants) {
    return { kind: 'counters', countCommanderCasts: true, ...riderSpells(rider.spells) };
  }
  // CR 101.2, 701.6a: "and that spell can't be countered": the spell the mana is spent on remembers it.
  if (grants === 'uncounterable') return { kind: 'uncounterable', ...riderSpells(rider.spells) };
  // Biophagus (CR 122.6): a fixed number of additional +1/+1 counters, carried by the mana like the commander's.
  if (typeof grants === 'object' && 'counters' in grants) {
    return { kind: 'counters', count: grants.counters, ...riderSpells(rider.spells) };
  }
  const byCommander = typeof grants === 'object' && 'scryCommanderCasts' in grants;
  const scry = grants === 'haste' || byCommander ? null : (grants as { scry: number }).scry;
  return {
    kind: grants === 'haste' ? 'haste' : 'scry',
    ...(byCommander ? { countCommanderCasts: true as const, source } : {}),
    ...(scry === null ? {} : { count: scry, source }),
    ...riderSpells(rider.spells),
  };
}

/** The spells a rider names, as the mana carries them (D-151, D-229, D-328). */
function riderSpells(
  spells: NonNullable<ManaAbility['spentRider']>['spells'],
): Pick<
  ManaRider,
  'commander' | 'sharesTypeWithCommander' | 'types' | 'subtypes' | 'colors' | 'manaValueAtMost'
> {
  return {
    ...(spells.commander === true ? { commander: true as const } : {}),
    ...(spells.sharesTypeWithCommander === true ? { sharesTypeWithCommander: true as const } : {}),
    ...(spells.types === undefined ? {} : { types: [...spells.types] }),
    ...(spells.subtypes === undefined ? {} : { subtypes: [...spells.subtypes] }),
    ...(spells.colors === undefined ? {} : { colors: [...spells.colors] }),
    ...(spells.manaValueAtMost === undefined ? {} : { manaValueAtMost: spells.manaValueAtMost }),
  };
}

/** Whether the production is chosen as a combination of mana (a filter land, "any combination of colors"): the activation names the mana (D-099, D-151). */
export function isCombinationProduction(production: ManaProduction): boolean {
  return (
    production.kind === 'combination' ||
    production.kind === 'anyCombination' ||
    production.kind === 'anyCombinationAmount' ||
    production.kind === 'anyCombinationTapped' ||
    production.kind === 'anyCombinationRemoved'
  );
}

/**
 * Issue 632: the most combinations of "Add X mana in any combination of colors" that are listed as choices. There are C(X + 4, 4) of them (CR 106.1b): 495 for
 * X = 8 but 249,900 for X = 47 (Selvala, Heart of the Wilds beside a 47-power creature), and every priority grant of the game weighed each one. Past the limit the
 * ability lists `representativeCombinations` instead, accepts any combination of X mana of the five colors that is named (`acceptedCombination`), and the payment
 * planner builds only the combinations that differ for the cost it pays (`PaymentSource.anyCombination`).
 */
export const MAX_LISTED_COMBINATIONS = 500;

/** How many ways there are to choose `count` mana of the five colors, C(count + 4, 4). */
export function combinationCount(count: number): number {
  return ((count + 1) * (count + 2) * (count + 3) * (count + 4)) / 24;
}

/** Whether "X mana in any combination of colors" has too many combinations to list them (`MAX_LISTED_COMBINATIONS`). */
export const isTooManyCombinations = (count: number): boolean =>
  combinationCount(count) > MAX_LISTED_COMBINATIONS;

/**
 * The combinations of `count` mana a player is shown when there are too many to list: all of one color, then every pair of colors split as evenly as
 * possible (the first of the pair has the odd mana) and all five colors as evenly as possible, in the order W, U, B, R, G.
 */
export function representativeCombinations(
  count: number,
  allowed: readonly ManaColor[] = COLORS,
): ManaColor[][] {
  const pool = COLORS.filter((c) => allowed.includes(c));
  const split = (colors: readonly ManaColor[]): ManaColor[] => {
    const each = Math.floor(count / colors.length);
    const extra = count % colors.length;
    return colors.flatMap((c, i) => Array.from({ length: each + (i < extra ? 1 : 0) }, () => c));
  };
  const out: ManaColor[][] = [];
  const seen = new Set<string>();
  const add = (colors: readonly ManaColor[]): void => {
    const combination = canonicalCombination(split(colors));
    const key = combination.join('');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(combination);
  };
  for (const c of pool) add([c]);
  for (let i = 0; i < pool.length; i += 1) {
    for (let j = i + 1; j < pool.length; j += 1) add([pool[i] as ManaColor, pool[j] as ManaColor]);
  }
  add(pool);
  return out;
}

/**
 * Every way to choose `count` mana of the five colors, each as a combination in `TYPE_ORDER` (D-151). With `distinct` (D-319, "two mana of different
 * colors") only the sets of different colors: the next pick starts after the last one, so no color is picked twice; colorless is not one of the five
 * (CR 105.1, 106.1b).
 */
export function colorMultisets(
  count: number,
  distinct: boolean,
  among: readonly ManaColor[] = COLORS,
): ManaColor[][] {
  // `among` keeps the order of `COLORS`, so the next pick never goes back (a multiset, not a sequence).
  const colors = (COLORS as readonly ManaColor[]).filter((c) => among.includes(c));
  const out: ManaColor[][] = [];
  const build = (from: number, picked: ManaColor[]): void => {
    if (picked.length === count) {
      out.push([...picked]);
      return;
    }
    for (let i = from; i < colors.length; i += 1) {
      picked.push(colors[i] as ManaColor);
      build(distinct ? i + 1 : i, picked);
      picked.pop();
    }
  };
  build(0, []);
  return out.map((o) => canonicalCombination(o));
}

/** The outcomes of every production that does not look at other permanents. */
function plainOutcomes(
  state: GameState,
  obj: GameObject,
  p: Exclude<ManaProduction, { kind: 'couldProduce' }>,
): ManaColor[][] {
  const seat = controllerOf(state, obj);
  switch (p.kind) {
    case 'chosenColor': {
      // D-149: "Add one mana of the chosen color": the color its permanent chose as it entered (CR 614.12, 607.2d); none chosen, none made.
      const color = obj.chosen?.color;
      // Issue 184: "Add {U} or one mana of the chosen color": the fixed color, or the chosen one when it differs (a choice of one mana).
      if (p.or !== undefined) {
        return color === undefined || color === p.or ? [[p.or]] : [[p.or], [color]];
      }
      // Issue 144: "Add four mana of the chosen color": `count` of them.
      return color === undefined ? [[]] : [Array.from({ length: p.count ?? 1 }, () => color)];
    }
    case 'fixed': {
      // CR 605.1a, 106.1 (Elementalist's Palette): "Add {C} for each charge counter on this artifact": the mana is added as many times as the amount says, read as the ability
      // is activated (a mana ability resolves at once).
      if (p.times !== undefined) {
        const times = amountOf(state, p.times, { controller: seat, source: obj.id }, []);
        return [Array.from({ length: Math.max(0, times) }, () => p.mana).flat()];
      }
      return [[...p.mana]];
    }
    case 'anyCombination':
      // D-151: "two mana in any combination of colors": every multiset of `count` of the five colors, or of the `colors` the text lists (Relic of Sauron).
      return colorMultisets(p.count, p.distinct === true, p.colors);
    case 'anyCombinationAmount': {
      // CR 106.1b, 605.3b: "Add X mana in any combination of colors, where X is ...": every multiset of X of the five colors, X read for the controller with the permanent as "this"
      // (a mana ability resolves at once). An amount of 0 or less is an empty outcome: nothing to pick.
      const n = Math.max(0, amountOf(state, p.amount, { controller: seat, source: obj.id }, []));
      // Two listed colors have only n + 1 combinations, so all are listed.
      if (p.colors !== undefined) return colorMultisets(n, false, p.colors);
      // Issue 632: too many combinations to list (`MAX_LISTED_COMBINATIONS`): a few of them, the others accepted when named (`acceptedCombination`).
      return isTooManyCombinations(n) ? representativeCombinations(n) : colorMultisets(n, false);
    }
    case 'anyOneColorSacrificed':
    case 'anyCombinationTapped':
    case 'anyCombinationRemoved':
      // CR 106.1b, 605.3b (Hazel of the Rootbloom): X is the number of permanents the player taps as the ability is activated, so no outcome can be listed from the game alone: the
      // activation names the combination (`activateManaAbility`), and the priority options list a few (`representativeCombinations`). Crucible of the Spirit Dragon is the same, with X the counters the activation removes.
      return [];
    case 'perExiledManaValue':
    case 'perSacrificedManaValue':
      // CR 605.3b, 202.3 (Illuminor Szeras): the mana is the mana value of the permanent the activation sacrifices, known only then, so no outcome is listed from the game alone: the
      // activation names the permanent (`activateManaAbility`) and the priority options hold one play for each (`priority.ts`).
      return [];
    case 'perCounterRemoved': {
      // CR 106.1, 118.3, 122.1, 605.3b (Mage-Ring Network): "Add {C} for each storage counter removed this way": one outcome for each number of counters the cost may remove, 1 up to the
      // counters of that kind on the permanent now, with as many mana as counters. Whether the permanent has the kind is the cost's business (`removeCountersAnyNumber`); none, no outcome.
      const have = Math.max(0, obj.counters[p.counter] ?? 0);
      return Array.from({ length: have }, (_, i) => Array.from({ length: i + 1 }, () => p.mana));
    }
    case 'anyColor':
      // D-145: "two mana of any one color": `count` mana of the one color chosen.
      return COLORS.map((c) => Array.from({ length: p.count ?? 1 }, () => c));
    case 'anyColorDevotion':
      // CR 700.5, 605.3b: "Choose a color. Add an amount of mana of that color equal to your devotion to that color": one outcome per color, with as many
      // mana as the controller's devotion to it now (a color with none is an empty outcome: nothing to pick).
      return COLORS.map((c) => Array.from({ length: devotionOf(state, seat, [c]) }, () => c));
    case 'anyColorAmount': {
      // CR 106.1b, 605.3b: "Add X mana of any one color, where X is this creature's power": one outcome per color, with as many mana as the amount is now, read for the
      // controller with the permanent as "this" (a mana ability resolves at once). An amount of 0 or less is an empty outcome: nothing to pick.
      const n = Math.max(0, amountOf(state, p.amount, { controller: seat, source: obj.id }, []));
      return COLORS.map((c) => Array.from({ length: n }, () => c));
    }
    case 'anyColorAmong': {
      // CR 106.1b, 105.2, 605.3b: one outcome per color the matching objects have between them, in the order W, U, B, R, G; with none, no outcome (nothing to pick).
      const found = colorSetAmongForSource(state, p.filter, obj);
      return COLORS.filter((c) => found.has(c)).map((c) => [c]);
    }
    case 'eachColorAmong': {
      // CR 105.2, 106.1b, 605.3b ("For each color among permanents you control, add one mana of that color"): one outcome with one mana of each color the permanents the
      // filter matches have between them, read for the controller with the permanent as "this" (a mana ability resolves at once); colorless is no color, so no mana of it.
      const colors = new Set<ManaColor>();
      for (const id of state.battlefield) {
        const other = state.objects[id];
        if (other === undefined) continue;
        if (!matchesFilter(state, other, p.filter, { controller: seat, source: obj.id })) continue;
        for (const color of derive(state, other).colors) colors.add(color);
      }
      return [inTypeOrder(colors)];
    }
    case 'oneOf':
      return [...new Set(p.colors)].map((c) => [c]);
    case 'combination': {
      const seen = new Set<string>();
      const out: ManaColor[][] = [];
      for (const option of p.options) {
        const canonical = canonicalCombination(option);
        const key = canonical.join('');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(canonical);
      }
      return out;
    }
    case 'commanderIdentity': {
      const identity = commanderIdentity(state, seat);
      return identity.length === 0 ? [[]] : identity.map((c) => [c]);
    }
    case 'byEffects':
      // Selvala (issue 128): the mana is made by the effects of the ability as it resolves, so none is known in advance and the planner has nothing to plan on.
      return [[]];
    case 'producedType':
      // CR 605.1b: only the effect of a triggered mana ability (`validateCard` refuses it as what a mana ability makes), read in `mana-triggers.ts`: no mana of its own.
      return [[]];
    default: {
      const unreachable: never = p;
      return unreachable;
    }
  }
}

/**
 * The types of mana in any outcome of a production that does not look at other permanents: the union of `plainOutcomes`, without listing
 * them (issue 632). "Add X mana in any combination of colors" has one outcome per multiset of X of the five colors, C(X + 4, 4) of them,
 * which grows past millions for a large X (Selvala, Heart of the Wilds with a big creature), while the types they hold are just the colors
 * a combination can use (CR 106.1b, 106.7).
 */
function plainTypes(
  state: GameState,
  obj: GameObject,
  p: Exclude<ManaProduction, { kind: 'couldProduce' }>,
): Set<ManaColor> {
  if (p.kind === 'anyCombination') {
    // `colorMultisets`: no mana for a count of 0, and none when `distinct` asks for more different colors than there are to pick from.
    const colors = COLORS.filter((c) => p.colors === undefined || p.colors.includes(c));
    const none = p.count <= 0 || (p.distinct === true && p.count > colors.length);
    return new Set(none ? [] : colors);
  }
  if (p.kind === 'anyCombinationAmount') {
    const n = amountOf(
      state,
      p.amount,
      { controller: controllerOf(state, obj), source: obj.id },
      [],
    );
    const listed = p.colors;
    return new Set(n > 0 ? COLORS.filter((c) => listed === undefined || listed.includes(c)) : []);
  }
  // Hazel of the Rootbloom: any of the five colors, as many mana as permanents the player taps.
  if (p.kind === 'anyCombinationRemoved' && p.colors !== undefined) {
    const listed = p.colors;
    return new Set(COLORS.filter((c) => listed.includes(c)));
  }
  if (
    p.kind === 'anyCombinationTapped' ||
    p.kind === 'anyCombinationRemoved' ||
    p.kind === 'anyOneColorSacrificed'
  ) {
    return new Set(COLORS);
  }
  const types = new Set<ManaColor>();
  for (const outcome of plainOutcomes(state, obj, p)) for (const m of outcome) types.add(m);
  return types;
}

type CouldProduce = Extract<ManaProduction, { kind: 'couldProduce' }>;

interface Entry {
  readonly abilities: readonly {
    readonly looksAt: readonly ObjectId[];
    readonly anyType: boolean;
  }[];
  readonly types: Set<ManaColor>;
}

/**
 * What the ability makes now (D-145): with `instead`, "If you control a creature with power 4 or greater, add two mana of any one color
 * instead" makes the other production while the condition holds (CR 608.2c), read for the permanent's controller with the permanent
 * as "this". The ability that is returned has that production and no `instead`.
 */
export function effectiveManaAbility(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): ManaAbility {
  const instead = ability.instead;
  if (instead === undefined) return ability;
  const { instead: _used, ...plain } = ability;
  const holds = evaluateCondition(state, instead.condition, {
    controller: controllerOf(state, obj),
    source: obj.id,
  });
  return holds ? { ...plain, production: instead.production } : plain;
}

function manaAbilities(state: GameState, obj: GameObject): ManaAbility[] {
  return derive(state, obj).abilities.flatMap((a) =>
    a.kind === 'mana' ? [effectiveManaAbility(state, obj, a)] : [],
  );
}

/** The permanents on the battlefield that a "could produce" ability of `source` looks at. */
function looksAt(state: GameState, source: GameObject, p: CouldProduce): ObjectId[] {
  const filter = { ...p.lands, zone: 'battlefield' as const };
  const ctx = { controller: controllerOf(state, source), source: source.id };
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && matchesFilter(state, obj, filter, ctx);
  });
}

/**
 * The types of mana each permanent on the battlefield could produce (CR 106.7), as described in the
 * header: the least fixed point over the "could produce" abilities. Only permanents that have such an
 * ability, or are looked at by one, are worth the work, so the map is built from every permanent but
 * the caller asks only when some ability needs it.
 */
function computeTypes(state: GameState): ReadonlyMap<ObjectId, ReadonlySet<ManaColor>> {
  const entries = new Map<ObjectId, Entry>();
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const types = new Set<ManaColor>();
    const abilities: { looksAt: readonly ObjectId[]; anyType: boolean }[] = [];
    for (const a of manaAbilities(state, obj)) {
      if (a.production.kind === 'couldProduce') {
        abilities.push({
          looksAt: looksAt(state, obj, a.production),
          anyType: a.production.anyType === true,
        });
      } else {
        for (const m of plainTypes(state, obj, a.production)) types.add(m);
      }
    }
    entries.set(id, { abilities, types });
  }
  // Each round adds to the sets and nothing is removed, so it ends after at most six types times
  // the number of permanents that look at others.
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of entries.values()) {
      for (const ability of entry.abilities) {
        for (const id of ability.looksAt) {
          for (const t of entries.get(id)?.types ?? []) {
            if ((t === 'C' && !ability.anyType) || entry.types.has(t)) continue;
            entry.types.add(t);
            changed = true;
          }
        }
      }
    }
  }
  return new Map([...entries].map(([id, e]) => [id, e.types]));
}

interface Cached {
  readonly battlefield: GameState['battlefield'];
  readonly definitions: GameState['definitions'];
  readonly effects: GameState['continuousEffects'];
  readonly types: ReadonlyMap<ObjectId, ReadonlySet<ManaColor>>;
}

const cache = new WeakMap<object, Cached>();

/**
 * Like `computeTypes`, kept for as long as the objects, the battlefield, the card definitions and the
 * continuous effects are the same (it holds nothing else of `state`), because a priority decision asks
 * for it once per "could produce" ability.
 */
export function couldProduceTypes(state: GameState): ReadonlyMap<ObjectId, ReadonlySet<ManaColor>> {
  const hit = cache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit.types;
  }
  const types = computeTypes(state);
  cache.set(state.objects, {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    types,
  });
  return types;
}

/**
 * One mana of any type (or color) that the permanents `p.lands` names could produce when this ability
 * of `source` resolves (CR 106.7): one outcome per type, in the order W, U, B, R, G, C. "Any color"
 * leaves colorless out (CR 106.1a, 106.1b). No outcome when no such type exists: the ability makes
 * no mana.
 */
function couldProduceOutcomes(
  state: GameState,
  source: GameObject,
  p: CouldProduce,
): ManaColor[][] {
  const types = couldProduceTypes(state);
  const found = new Set<ManaColor>();
  for (const id of looksAt(state, source, p)) {
    for (const t of types.get(id) ?? []) found.add(t);
  }
  if (p.anyType !== true) found.delete('C');
  // Incubation Druid: `count` mana, all of the one type chosen.
  return inTypeOrder(found).map((t) => Array.from({ length: p.count ?? 1 }, () => t));
}

/**
 * Each possible outcome of a mana ability of `obj`: a list of mana. The color or combination the
 * player picks is one of them. An empty list of outcomes means the ability makes nothing now; an
 * outcome with no mana (the commander's identity with no commander, CR 903.4f) makes none either.
 */
export function productionOutcomes(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): ManaColor[][] {
  const outcomes = ownOutcomes(state, obj, ability);
  // CR 106.12, 614.1a, 614.5 (Mana Reflection): tapping the permanent for mana makes twice as much of that mana, once for each effect.
  const times = manaMultiplier(state, obj, ability);
  return times === 1 ? outcomes : outcomes.map((o) => multipliedOutcome(o, times));
}

function ownOutcomes(state: GameState, obj: GameObject, ability: ManaAbility): ManaColor[][] {
  const p = effectiveManaAbility(state, obj, ability).production;
  if (p.kind === 'couldProduce') return couldProduceOutcomes(state, obj, p);
  // CR 605.3b (Empowered Autogenerator): the ability puts its counters first, so an amount counts after them.
  if (ability.putCounter !== undefined) {
    const put = putOwnCounters(state, obj.id, ability, controllerOf(state, obj));
    const after = put.state.objects[obj.id];
    if (after !== undefined) return plainOutcomes(put.state, after, p);
  }
  return plainOutcomes(state, obj, p);
}

/**
 * How much mana "Add X mana in any combination of colors" makes now, when it makes too many combinations to list (`MAX_LISTED_COMBINATIONS`): X, read as
 * `productionOutcomes` reads it. Null for any other ability and for a small X, whose combinations are all listed.
 */
export function unlistedCombinationSize(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
): number | null {
  const p = effectiveManaAbility(state, obj, ability).production;
  if (p.kind !== 'anyCombinationAmount' || p.colors !== undefined) return null;
  // CR 614.1a (Mana Reflection): the combination named would be made twice as much, so only the few combinations that are listed (and doubled) are offered.
  if (manaMultiplier(state, obj, ability) > 1) return null;
  let at = state;
  let source = obj;
  // CR 605.3b (Empowered Autogenerator): the ability puts its counters first, so an amount counts after them.
  if (ability.putCounter !== undefined) {
    const put = putOwnCounters(state, obj.id, ability, controllerOf(state, obj));
    const after = put.state.objects[obj.id];
    if (after !== undefined) {
      at = put.state;
      source = after;
    }
  }
  const n = Math.max(
    0,
    amountOf(at, p.amount, { controller: controllerOf(at, source), source: source.id }, []),
  );
  return isTooManyCombinations(n) ? n : null;
}

/**
 * The combination a player names for an ability that makes too many combinations to list (`unlistedCombinationSize`): any `size` mana of the five colors
 * (CR 106.1b, 605.3b), in the order of `TYPE_ORDER`; null when the ability lists all its combinations or the one named is not one.
 */
export function acceptedCombination(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
  combination: readonly ManaColor[],
): ManaColor[] | null {
  const size = unlistedCombinationSize(state, obj, ability);
  if (size === null || combination.length !== size) return null;
  const colors: readonly ManaColor[] = COLORS;
  return combination.every((c) => colors.includes(c)) ? canonicalCombination(combination) : null;
}

/**
 * The types of mana a land could produce (CR 106.7), in the order W, U, B, R, G, C, for its view (issue 22: the board frames a land in the colours of its mana,
 * as a land is colourless itself). On the battlefield it is what `couldProduceTypes` says, "could produce" abilities included; anywhere else it is what the
 * card's own mana abilities make, read for its owner, and an ability that looks at other permanents ("any type that a land you control could produce") adds
 * nothing, since the card is not there to look.
 */
export function landManaTypes(state: GameState, obj: GameObject): ManaColor[] {
  if (obj.zone === 'battlefield') return inTypeOrder(couldProduceTypes(state).get(obj.id) ?? []);
  const found = new Set<ManaColor>();
  for (const a of manaAbilities(state, obj)) {
    if (a.production.kind === 'couldProduce') continue;
    for (const m of plainTypes(state, obj, a.production)) found.add(m);
  }
  return inTypeOrder(found);
}
