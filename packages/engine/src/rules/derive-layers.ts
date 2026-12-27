/**
 * The layers of CR 613 that continuous effects from resolved spells and abilities
 * (`GameState.continuousEffects`) take part in, as `derive` applies them to one object. Each
 * function is one layer; `derive.ts` calls them in the order of CR 613.1 and passes what the
 * static abilities of permanents (`derive-statics.ts`) add in the same layer.
 *
 *   layer 4 (CR 613.1d)  types and subtypes        `applyTypeLayer`
 *   layer 5 (CR 613.1e)  colors                    `applyColorLayer`
 *   layer 6 (CR 613.1f)  abilities                 `applyAbilityLayer`
 *   layer 7b (CR 613.4b) set power and toughness   `applyPtLayers`
 *   layer 7c (CR 613.4c) counters and +N/+N        `applyPtLayers`
 *
 * Within a layer the effects apply in timestamp order (CR 613.7): the list is kept in the order
 * the effects were created (CR 613.7b) and a permanent's own static abilities carry the timestamp
 * of their permanent (CR 613.7a), so layer 6 merges the two by number. Dependencies (CR 613.8) are
 * not modelled: no supported effect depends on another, and `docs/ROADMAP.md` lists the gap. Layers
 * 1 (copy effects), 2 (control) and 3 (text) have no effect to apply here (layer 1 is `copiable.ts`, layer 2 `control.ts`, layer 3 `text-change.ts`, 7a
 * is `derive-count.ts`), and neither has layer 7d (switching).
 *
 * `derive` recomputes every object from its base characteristics each time (CR 613.1, 613.5), so an
 * effect that ends simply stops being in the list and nothing needs undoing.
 */
import type { Ability, Keyword } from '../ast/types';
import {
  type CardType,
  COLORS,
  type Color,
  LAND_TYPES,
  type Subtype,
  type Supertype,
  subtypeFitsTypes,
  subtypeSet,
} from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { ContinuousChange, ContinuousEffect } from '../state/types';
import { expansionOf } from './derive-keywords';
import { effectsOn } from './effects-on';
import { areBasicLandTypes } from './land-types';

export { effectsOn };

/** The change kinds of one layer, narrowed so a layer function only sees its own. */
type ChangeOf<K extends ContinuousChange['kind']> = Extract<ContinuousChange, { kind: K }>;
type EffectOf<K extends ContinuousChange['kind']> = ContinuousEffect & { change: ChangeOf<K> };

const NO_COLORS: readonly Color[] = [];

function ofKind<K extends ContinuousChange['kind']>(
  effects: readonly ContinuousEffect[],
  kind: K,
): EffectOf<K>[] {
  return effects.filter((e): e is EffectOf<K> => e.change.kind === kind);
}

// ---- Layer 4 (CR 613.1d)

export interface TypeLine {
  readonly types: readonly CardType[];
  readonly subtypes: readonly Subtype[];
}

/**
 * Layer 4 (CR 613.1d): "becomes a [type]" effects, in timestamp order.
 * - New card types replace the old ones, except that an instant or sorcery stays one (CR 205.1a).
 * - New subtypes replace the subtypes of their own set and keep the others (CR 205.1a, 205.3d): creature types replace the creature types,
 *   an artifact type ("is a Treasure artifact", Minimus Containment) the artifact types.
 * - A card type that is gone takes its correlated subtypes with it (CR 205.1a): without creature or
 *   kindred, no creature type stays, and a planeswalker that is no longer one loses its planeswalker type.
 * - An `additive` effect ("becomes an artifact creature", "in addition to its other types", CR
 *   205.1b) replaces nothing: it adds its card types and subtypes to everything the object has. A
 *   Vehicle that is crewed is the case (CR 702.122a); it keeps the Vehicle subtype and its artifact
 *   type, and is a creature until the effect ends.
 */
export function applyTypeLayer(
  base: TypeLine,
  effects: readonly ContinuousEffect[],
  changeling = false,
): TypeLine {
  let { types, subtypes } = base;
  // CR 702.73a, 613.3: Changeling is a characteristic-defining ability, applied first in its layer: the
  // object is every creature type. A subtype list holds creature types only for a creature or a kindred
  // object (CR 205.3d), so it adds them to nothing else.
  if (changeling && (types.includes('creature') || types.includes('kindred'))) {
    subtypes = [...new Set([...subtypes, ...CREATURE_TYPES])];
  }
  for (const e of ofKind(effects, 'setTypes')) {
    if (e.change.loseCreatureTypes === true) {
      // CR 205.3m, 613.1d: every creature type goes (the artifact, land and other types stay).
      subtypes = subtypes.filter((s) => !CREATURE_TYPES.includes(s));
      continue;
    }
    if (e.change.loseLandTypes === true) {
      // CR 205.3i, 613.1d (Ultima): every land type goes, so a basic land type's intrinsic mana ability goes with it (CR 305.6).
      subtypes = subtypes.filter((s) => !LAND_TYPES.includes(s));
      continue;
    }
    if (e.change.remove !== undefined) {
      // CR 205.1a (D-229): a card type is removed; the subtypes of that type go unless another type the object has still allows them.
      const gone = e.change.remove;
      types = types.filter((t) => !gone.includes(t));
      subtypes = subtypes.filter((s) => subtypeFitsTypes(s, types));
      continue;
    }
    if (e.change.additive === true) {
      if (e.change.types !== undefined) types = [...new Set([...types, ...e.change.types])];
      if (e.change.subtypes !== undefined) {
        subtypes = [...new Set([...subtypes, ...e.change.subtypes])];
      }
      continue;
    }
    if (e.change.types !== undefined) {
      const kept = types.filter((t) => t === 'instant' || t === 'sorcery');
      types = [...new Set([...kept, ...e.change.types])];
    }
    if (e.change.subtypes !== undefined) {
      // CR 305.7, 205.1a (D-474): basic land types set a land's subtype: the land types it had go and everything else, creature types too, stays.
      subtypes = areBasicLandTypes(e.change.subtypes)
        ? [...new Set([...subtypes.filter((s) => !LAND_TYPES.includes(s)), ...e.change.subtypes])]
        : replaceSubtypeSets(subtypes, e.change.subtypes);
    }
    // CR 205.1a (Sarkhan the Masterless): a card type that was replaced takes its subtypes with it, a planeswalker's too, unless another type the object has allows them.
    subtypes = subtypes.filter((s) => subtypeFitsTypes(s, types));
  }
  return types === base.types && subtypes === base.subtypes ? base : { types, subtypes };
}

/**
 * CR 205.4a, 613.1d (Cacophony Unleashed): the supertypes an object has once the effects that add them have applied (they are added to its own, in layer 4, and never replaced by a
 * type change). The list is returned as it is when no effect adds one.
 */
export function applySupertypes(
  base: readonly Supertype[],
  effects: readonly ContinuousEffect[],
): readonly Supertype[] {
  let out = base;
  for (const e of ofKind(effects, 'setTypes')) {
    const added = e.change.supertypes;
    if (added === undefined) continue;
    const fresh = added.filter((s) => !out.includes(s));
    if (fresh.length > 0) out = [...out, ...fresh];
  }
  return out;
}

/** CR 205.1a: `next` replaces the subtypes of `subtypes` that are of the same sets (creature types, artifact types, ...) as one of `next`; the others stay. */
function replaceSubtypeSets(
  subtypes: readonly Subtype[],
  next: readonly Subtype[],
): readonly Subtype[] {
  const sets = new Set(next.map(subtypeSet));
  return [...new Set([...subtypes.filter((s) => !sets.has(subtypeSet(s))), ...next])];
}

/** CR 612.8: the name the effects that set one give an object, the last one winning (timestamp order, CR 613.7); undefined when none sets it. */
export function nameSetBy(effects: readonly ContinuousEffect[]): string | undefined {
  let name: string | undefined;
  for (const e of ofKind(effects, 'setTypes')) {
    if (e.change.name !== undefined) name = e.change.name;
  }
  return name;
}

// ---- Layer 5 (CR 613.1e)

/**
 * Layer 5: "becomes [color]" effects replace the colors (CR 105.3); the last one wins. Devoid (CR 702.114a)
 * is a characteristic-defining ability, applied first in its layer (CR 613.3): the object is colorless
 * before any effect gives it a color. So is "~ is all colors" (`allColors`, CR 604.3): every color before any effect.
 */
export function applyColorLayer(
  base: readonly Color[],
  effects: readonly ContinuousEffect[],
  devoid = false,
  allColors = false,
): readonly Color[] {
  // CR 604.3, 613.3 (Transguild Courier): "~ is all colors" is a characteristic-defining ability too, applied first in layer 5.
  let colors: readonly Color[] = allColors ? COLORS : devoid ? NO_COLORS : base;
  for (const e of ofKind(effects, 'setColors')) {
    // CR 105.3, 613.1e: "in addition to its other colors" adds to the colors the object has; otherwise they replace them.
    colors = [
      ...new Set(e.change.additive === true ? [...colors, ...e.change.colors] : e.change.colors),
    ];
  }
  return colors;
}

// ---- Layer 6 (CR 613.1f)

/**
 * An ability granted by a static ability of a permanent (a keyword, D-099: a mana ability), with the
 * timestamp of that permanent.
 */
export interface StaticGrant {
  /** The ability given, or null for "loses all abilities" (D-145): it removes what the object has at that timestamp. */
  readonly ability: Ability | null;
  readonly timestamp: number;
  /** "Equipped creature loses flying" (CR 613.1f): the keyword taken away at this timestamp (`ability` is null); the object keeps its other abilities. */
  readonly loses?: Keyword['kind'];
  /** "... and can't have or gain flying" (CR 613.1f, 613.7): the keyword is taken out after every step, whatever its timestamp. */
  readonly cantHave?: true;
}

/**
 * Whether the list already has what a grant would add: the same keyword (the kind identifies a keyword without parameters; protection, D-376,
 * and landwalk, D-473, are the exceptions, below, and afflict is counted by instance, `INSTANCE_KEYWORDS`),
 * or a mana ability written the same way (a land given "{T}: Add one mana of any color" twice has it
 * once, which changes nothing in play).
 */
function hasAbility(list: readonly Ability[], grant: Ability): boolean {
  if (grant.kind === 'keyword') {
    // CR 702.16g, 702.16m (D-376): protection from different qualities are separate abilities ("protection from red" and "protection from artifacts"
    // are two), and only the same quality twice is redundant: a protection is the same as another when it names the same thing.
    if (grant.keyword.kind === 'protection') {
      const written = JSON.stringify(grant.keyword);
      return list.some((a) => a.kind === 'keyword' && JSON.stringify(a.keyword) === written);
    }
    // CR 702.14e (D-473): landwalks of different land types are different abilities; the same one twice is redundant.
    if (grant.keyword.kind === 'landwalk') {
      const landType = grant.keyword.landType;
      return list.some(
        (a) =>
          a.kind === 'keyword' && a.keyword.kind === 'landwalk' && a.keyword.landType === landType,
      );
    }
    // CR 702.29a (issue 104): a cycling ability is an activated ability of its own, so cycling with another cost is another ability; the same cost twice is redundant.
    // CR 702.6d: equip abilities with another cost or another restriction are other abilities; the same one twice is redundant.
    if (grant.keyword.kind === 'equip') {
      const written = JSON.stringify(grant.keyword);
      return list.some((a) => a.kind === 'keyword' && JSON.stringify(a.keyword) === written);
    }
    if (grant.keyword.kind === 'cycling') {
      const written = JSON.stringify(grant.keyword);
      return list.some((a) => a.kind === 'keyword' && JSON.stringify(a.keyword) === written);
    }
    return list.some((a) => a.kind === 'keyword' && a.keyword.kind === grant.keyword.kind);
  }
  // D-151: an activated or a triggered ability is given by each source that grants it (two sources, two instances).
  if (grant.kind !== 'mana') return false;
  const written = JSON.stringify(grant);
  return list.some((a) => a.kind === 'mana' && JSON.stringify(a) === written);
}

/**
 * The keywords whose instances each count (CR 702.83b: exalted, CR 702.108b: prowess, CR 702.130b: afflict, D-638: ward, CR 702.86b: annihilator, CR 702.116b: myriad, CR 702.105b: dethrone, CR 702.144a: demonstrate, CR 702.40b: storm, CR 702.85c: cascade)
 * and so are not added once only (a spell that is given demonstrate, storm or cascade has the trigger of the grant besides the ones it has printed).
 */
const INSTANCE_KEYWORDS: readonly (string | null)[] = [
  'exalted',
  'prowess',
  'afflict',
  'mobilize',
  'fabricate',
  'graft',
  // CR 702.54c: each instance of bloodthirst applies separately.
  'bloodthirst',
  'ward',
  'annihilator',
  // CR 702.164b (Skrelv): every instance of toxic counts in the total toxic value.
  'toxic',
  // CR 702.189a: each instance of firebending is its own triggered ability (the ruling: "Multiple instances of firebending on the same creature trigger separately").
  'firebending',
  'myriad',
  'extort',
  // CR 702.100a (Evolve; Scryfall ruling 2022-10-07): multiple instances of evolve trigger separately.
  'evolve',
  // CR 702.121b: if a creature has multiple instances of melee, each triggers separately.
  'melee',
  // CR 702.105b: if a creature has multiple instances of dethrone, each triggers separately.
  'dethrone',
  // CR 702.134b: if a creature has multiple instances of mentor, each triggers separately.
  'mentor',
  // CR 702.110a: each instance of exploit is its own enters trigger (a granted one besides a printed one).
  'exploit',
  // CR 702.97a: each instance of scavenge is an activated ability of its own (Young Deathclaws: "doesn't affect the scavenge cost of a creature's other scavenge ability").
  'scavenge',
  // CR 702.149b: if a creature has multiple instances of training, each triggers separately.
  'training',
  'demonstrate',
  'storm',
  'cascade',
  // CR 702.153b: each instance of casualty is paid for on its own (its own question as the spell is cast); the one trigger that copies the spell is added once (below).
  'casualty',
  // CR 702.78b: each instance of conspire is paid for on its own (its own question as the spell is cast); the one trigger that copies the spell is added once (below).
  'conspire',
];

/** The keywords whose instances share the one triggered ability they expand to (it counts the payments of the instances). */
const ONE_TRIGGER_KEYWORDS: readonly (string | null)[] = ['casualty', 'conspire'];

/** The keywords a grant gives together with the abilities they stand for, once (D-478: Decayed, a static and a triggered ability; CR 702.56a: a Replicate given to a spell, with its trigger). */
const EXPANDED_WHEN_GRANTED: readonly (string | null)[] = [
  'decayed',
  // CR 702.98a: a granted unleash has its static ability "can't block as long as it has a +1/+1 counter" too.
  'unleash',
  // CR 702.93a (Undying): a granted undying is the triggered ability the keyword stands for.
  'undying',
  // CR 702.79a (Persist): a granted persist is the triggered ability the keyword stands for.
  'persist',
  'cycling',
  'replicate',
  'encore',
  // CR 702.84a: Unearth given to a card of a graveyard (Solemn Doomguide) is the activated ability it stands for.
  'unearth',
  // CR 702.6a: a granted equip is the activated ability it stands for ("Treasures you control have equip {3}").
  'equip',
  // CR 702.122a: a granted crew is the activated ability it stands for ("Vehicles you control have crew 2", an Aura that makes a permanent a Vehicle with crew 5).
  'crew',
  // CR 702.49a: ninjutsu given to a card in a hand (Satoru Umezawa) is the activated ability it stands for.
  'ninjutsu',
];

function keywordKindOf(ability: Ability): string | null {
  return ability.kind === 'keyword' ? ability.keyword.kind : null;
}

/** One step of layer 6 (`applyAbilityLayer`), in timestamp order. */
interface LayerSixStep {
  readonly timestamp: number;
  /** The ability given; null with no `losesKeyword` for "loses all abilities". */
  readonly grant: Ability | null;
  /** CR 613.1f (`replaceEnchant`): the enchant ability taken away at this timestamp, as `grant` is given. */
  readonly loses?: Ability;
  /** CR 613.1f (`loseKeyword`): the keyword taken away at this timestamp, whatever gave it. */
  readonly losesKeyword?: Keyword['kind'];
}

/** The steps of layer 6 that made each list `applyAbilityLayer` returned, kept by the identity of the list (a list is never changed). */
const stepsOf = new WeakMap<readonly Ability[], readonly LayerSixStep[]>();

/**
 * CR 613.7a: the timestamp of the effect that gave `ability` to an object whose abilities after layer 6 are `abilities` (the list `applyAbilityLayer` returned, or `derive`
 * gives): the grant that added it after the last "loses all abilities". Null for an ability the object has without a grant (printed, or copied).
 */
export function grantTimestampOf(abilities: readonly Ability[], ability: Ability): number | null {
  const steps = stepsOf.get(abilities);
  if (steps === undefined) return null;
  let at: number | null = null;
  for (const step of steps) {
    if (step.grant === null && step.losesKeyword === undefined) at = null;
    else if (step.grant === ability && at === null) at = step.timestamp;
  }
  return at;
}

/**
 * Layer 6 (CR 613.1f, 613.7): starting from the abilities the object has printed (with the
 * expansions of its keywords), the keyword grants of static abilities and of continuous effects
 * and the "loses all abilities" effects apply in timestamp order. "Loses all abilities" removes
 * what the object has at that timestamp, granted abilities included; an ability granted later
 * still applies (CR 613.7). A keyword or mana ability the object already has is not added twice.
 * A static ability grants a keyword or, D-099, a mana ability ("Lands you control have ...").
 */
export function applyAbilityLayer(
  printed: readonly Ability[],
  grants: readonly StaticGrant[],
  effects: readonly ContinuousEffect[],
): readonly Ability[] {
  const steps: LayerSixStep[] = grants.map((g) => ({
    timestamp: g.timestamp,
    grant: g.ability,
    ...(g.loses === undefined ? {} : { losesKeyword: g.loses }),
  }));
  for (const e of effects) {
    if (e.change.kind === 'grantKeyword') {
      steps.push({
        timestamp: e.timestamp,
        grant: { kind: 'keyword', keyword: e.change.keyword },
      });
    } else if (e.change.kind === 'grantAbility') {
      steps.push({ timestamp: e.timestamp, grant: e.change.ability });
    } else if (e.change.kind === 'loseKeyword') {
      // CR 613.1f (Shadowspear): "lose hexproof" takes the keyword away at its timestamp; one granted later still applies (CR 613.7).
      steps.push({ timestamp: e.timestamp, grant: null, losesKeyword: e.change.keyword });
    } else if (e.change.kind === 'loseAllAbilities') {
      steps.push({ timestamp: e.timestamp, grant: null });
    } else if (e.change.kind === 'replaceEnchant') {
      // CR 613.1f, 702.5a (Animate Dead): "it loses \"enchant ...\" and gains \"enchant ...\"": one step, the ability goes and the other comes.
      steps.push({
        timestamp: e.timestamp,
        grant: { kind: 'keyword', keyword: e.change.gains },
        loses: { kind: 'keyword', keyword: e.change.loses },
      });
    }
  }
  // CR 702.11b, 702.18a, 613.1f (D-649): "can't have hexproof or shroud" holds for every timestamp, so the two are taken out after all the steps.
  const noHexproofShroud = effects.some((e) => e.change.kind === 'loseHexproofShroud');
  // CR 613.1f, 613.7 (Archetype of Imagination): "can't have or gain" a keyword holds for every timestamp, so it is taken out after all the steps.
  const cantHave = new Set<Keyword['kind']>(
    grants.flatMap((g) => (g.cantHave === true && g.loses !== undefined ? [g.loses] : [])),
  );
  if (steps.length === 0 && !noHexproofShroud) return printed;
  // `sort` is stable, so grants with one timestamp (one permanent) keep their written order.
  steps.sort((a, b) => a.timestamp - b.timestamp);
  let abilities = printed;
  for (const step of steps) {
    if (step.losesKeyword !== undefined) {
      // CR 613.1f (Colossus Hammer): "loses flying" takes the keyword away at its timestamp; one granted later still applies (CR 613.7).
      const gone = step.losesKeyword;
      abilities = abilities.filter((a) => !(a.kind === 'keyword' && a.keyword.kind === gone));
      continue;
    }
    if (step.loses !== undefined && step.grant !== null) {
      // The ability that goes is replaced where it stands, so the abilities after it keep the index they had (triggers and activations refer to indexes).
      const gone = JSON.stringify(step.loses);
      const at = abilities.findIndex((a) => JSON.stringify(a) === gone);
      if (at >= 0) {
        const given: Ability = step.grant;
        const rest = abilities.filter((_, i) => i !== at);
        abilities = hasAbility(rest, given)
          ? rest
          : abilities.map((a, i) => (i === at ? given : a));
        continue;
      }
    }
    if (step.grant === null) abilities = [];
    else if (INSTANCE_KEYWORDS.includes(keywordKindOf(step.grant))) {
      // CR 702.83b, 702.108b, 702.130b (D-149, D-472): every instance of exalted, prowess or afflict is its own triggered ability, so each grant adds one,
      // whatever the object already has, and the triggered ability the keyword stands for with it.
      // CR 702.153b (Casualty), 702.78b (Conspire): the trigger of the instances is one ability that copies the spell once for each payment, so a second instance adds none.
      const expansion = expansionOf(step.grant).filter(
        (e) =>
          !ONE_TRIGGER_KEYWORDS.includes(keywordKindOf(step.grant ?? e)) ||
          !abilities.some((a) => JSON.stringify(a) === JSON.stringify(e)),
      );
      abilities = [...abilities, step.grant, ...expansion];
    } else if (!hasAbility(abilities, step.grant)) {
      // D-478 (CR 702.147a): a granted decayed has the static and the triggered ability it stands for, once.
      abilities = EXPANDED_WHEN_GRANTED.includes(keywordKindOf(step.grant))
        ? [...abilities, step.grant, ...expansionOf(step.grant)]
        : [...abilities, step.grant];
    }
  }
  const out =
    noHexproofShroud || cantHave.size > 0
      ? abilities.filter(
          (a) =>
            !(
              a.kind === 'keyword' &&
              ((noHexproofShroud &&
                (a.keyword.kind === 'hexproof' ||
                  a.keyword.kind === 'hexproofFrom' ||
                  a.keyword.kind === 'shroud')) ||
                cantHave.has(a.keyword.kind) ||
                // CR 702.11e: what makes a permanent lose hexproof takes every "hexproof from" too.
                (a.keyword.kind === 'hexproofFrom' && cantHave.has('hexproof')))
            ),
        )
      : abilities;
  // CR 613.7a: what gave each ability, and when, for `grantTimestampOf`. Not for the printed list itself, which no step changed.
  if (out !== printed) stepsOf.set(out, steps);
  return out;
}

// ---- Layer 7 (CR 613.4)

/**
 * The power and toughness the counters of an object add (CR 122.1a, 613.4c): a +X/+Y counter adds X to the power and Y to the toughness and a -X/-Y counter subtracts them
 * ("+1/+1", "-1/-1", "-0/-1": the counter is named as the engine writes it, `[+-]X/[+-]Y`). A counter of any other name (a loyalty, a keyword or a "page" counter) adds nothing.
 */
export function counterPtBonus(counters: Readonly<Record<string, number>>): {
  readonly power: number;
  readonly toughness: number;
} {
  let power = 0;
  let toughness = 0;
  for (const name of Object.keys(counters)) {
    const n = counters[name] ?? 0;
    if (n === 0) continue;
    const m = PT_COUNTER.exec(name);
    if (m === null) continue;
    power += n * Number(m[1]);
    toughness += n * Number(m[2]);
  }
  return { power, toughness };
}

const PT_COUNTER = /^([+-]\d+)\/([+-]\d+)$/;

/**
 * Counters of a kind that carries its own continuous effect on what the Equipment holding them is attached to: "each hone counter on an Equipment grants +1/+0 to equipped
 * creature" (Sting, Bilbo's Sword; the effect comes from the counter and works for any Equipment, only while it is attached). Layer 7c (CR 613.4c).
 */
const EQUIPMENT_COUNTER_PT: Readonly<Record<string, { power: number; toughness: number }>> = {
  hone: { power: 1, toughness: 0 },
};

/** The power and toughness the counters on an Equipment give the creature it is attached to (layer 7c, CR 613.4c). */
export function equipmentCounterPtBonus(counters: Readonly<Record<string, number>>): {
  readonly power: number;
  readonly toughness: number;
} {
  let power = 0;
  let toughness = 0;
  for (const name of Object.keys(EQUIPMENT_COUNTER_PT)) {
    const n = counters[name] ?? 0;
    const per = EQUIPMENT_COUNTER_PT[name];
    if (n <= 0 || per === undefined) continue;
    power += n * per.power;
    toughness += n * per.toughness;
  }
  return { power, toughness };
}

/**
 * The base power and toughness of a creature (CR 208.4b, 613.4b): what its printed or characteristic-defining values are after the effects that set
 * them (layer 7b, the last by timestamp wins), before any counter or "+N/+N" effect (layer 7c). "A creature with power greater than its base power"
 * compares the power `applyPtLayers` gives with this.
 */
export function basePtOf(
  base: { readonly power: number | null; readonly toughness: number | null },
  effects: readonly ContinuousEffect[],
): { readonly power: number | null; readonly toughness: number | null } {
  let power = base.power;
  let toughness = base.toughness;
  for (const e of ofKind(effects, 'setPt')) {
    power = e.change.power ?? power;
    toughness = e.change.toughness ?? toughness;
  }
  return { power, toughness };
}

/**
 * Layers 7b and 7c (CR 613.4b, 613.4c). Effects that set power and toughness apply first, in
 * timestamp order, and the last one wins; the caller does not call this for a noncreature, which
 * has no power or toughness whatever is set on it (CR 208.3, 208.3a). Then everything that modifies them is added: counters (CR 122.1b),
 * `modifyPt` effects and the static "+N/+N" of permanents (`staticPower`, `staticToughness`).
 * Addition commutes, so the timestamp order inside layer 7c does not change the sum. An object
 * with no power or toughness after layer 7b has none (CR 208.3).
 */
export function applyPtLayers(
  base: { readonly power: number | null; readonly toughness: number | null },
  effects: readonly ContinuousEffect[],
  counterBonus: { readonly power: number; readonly toughness: number },
  staticPower: number,
  staticToughness: number,
): { readonly power: number | null; readonly toughness: number | null } {
  const { power, toughness } = basePtOf(base, effects);
  if (power === null || toughness === null) return { power, toughness };
  let addPower = counterBonus.power + staticPower;
  let addToughness = counterBonus.toughness + staticToughness;
  for (const e of ofKind(effects, 'modifyPt')) {
    addPower += e.change.power;
    addToughness += e.change.toughness;
  }
  const sums = { power: power + addPower, toughness: toughness + addToughness };
  // CR 613.4d (layer 7d): switching power and toughness applies after every other effect, whatever the timestamps; each switch switches again.
  const switches = ofKind(effects, 'switchPt').length;
  return switches % 2 === 1 ? { power: sums.toughness, toughness: sums.power } : sums;
}
