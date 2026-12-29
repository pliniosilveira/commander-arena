/**
 * Which permanents have lost all their abilities (CR 613.1f): by a continuous effect of a resolved spell or ability, or (D-145:
 * "Enchanted creature loses all abilities", the `loseAllAbilities` static) by the Aura or Equipment attached to them. The rest of
 * `derive` (the static abilities and the characteristic-defining abilities a permanent has) treats both alike. A group that loses all abilities is in
 * `lost-abilities.ts`, which adds it to what is here. The scan of
 * attachments reads the printed abilities of the permanents that are attached to something (no `derive`: `derive` depends on this
 * file) and is kept for as long as the objects, the battlefield and the card definitions are the same.
 */

import type { ObjectFilter } from '../ast/types';
import type { CardType } from '../characteristics';
import type { ObjectId } from '../ids';
import type { ContinuousEffect, GameState } from '../state/types';
import { copiableValues } from './copiable';
import { areBasicLandTypes, landGroupOf, landTypeSetIds, matchesLandGroup } from './land-types';

interface Cached {
  readonly battlefield: GameState['battlefield'];
  readonly definitions: GameState['definitions'];
  readonly effects: GameState['continuousEffects'];
  readonly lost: ReadonlySet<ObjectId>;
}

const NONE: ReadonlySet<ObjectId> = new Set();
const cache = new WeakMap<object, Cached>();

function scan(state: GameState): ReadonlySet<ObjectId> {
  let lost: Set<ObjectId> | null = null;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || obj.attachedTo === null) continue;
    const host = state.objects[obj.attachedTo];
    if (host?.zone !== 'battlefield') continue;
    const loses = copiableValues(state, obj).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'loseAllAbilities',
    );
    if (!loses) continue;
    lost ??= new Set();
    lost.add(host.id);
  }
  return lost ?? NONE;
}

/** The permanents that a static `loseAllAbilities` of what is attached to them makes lose their abilities. */
export function attachedLostAbilities(state: GameState): ReadonlySet<ObjectId> {
  const hit = cache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit.lost;
  }
  const lost = scan(state);
  cache.set(state.objects, {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    lost,
  });
  return lost;
}

/**
 * Whether a continuous effect, or the static ability of an Aura or Equipment attached to it (D-145), makes `id` lose all abilities (its
 * printed static abilities go too). Not the group effects of `lost-abilities.ts` (Sludge Monster), which read the filter of the group and so need
 * `rules/static-subject.ts`; `static-control.ts` reads this one because that file comes before `control.ts` (no import cycle).
 */
export function hasLostAbilitiesBase(state: GameState, id: ObjectId): boolean {
  return (
    effectLostAbilities(state.continuousEffects).has(id) ||
    attachedLostAbilities(state).has(id) ||
    landLostRulesText(state, id)
  );
}

/**
 * CR 305.7 (D-474): a land whose basic land types an effect set loses all abilities generated from its rules text, its static abilities among them. The abilities
 * other effects give it stay (layer 6 comes after), which `derive` keeps by not removing them.
 */
export function landLostRulesText(state: GameState, id: ObjectId): boolean {
  if (attachedLandTypeSetIds(state).has(id) || groupLandTypeSetIds(state).has(id)) return true;
  if (!landSetBy(state.continuousEffects).has(id)) return false;
  const obj = state.objects[id];
  return obj !== undefined && copiableValues(state, obj).characteristics.types.includes('land');
}

const attachedSetCache = new WeakMap<object, Cached>();

/**
 * CR 305.7, 613.1d (Song of the Dryads): the permanents an attached Aura's static `setTypes` makes a land of a basic land type, replacing their types. An attached permanent that
 * another one so made a land has lost its own rules text, so it makes no land of its host.
 */
export function attachedLandTypeSetIds(state: GameState): ReadonlySet<ObjectId> {
  const hit = attachedSetCache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit.lost;
  }
  const setters: { source: ObjectId; host: ObjectId }[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || obj.attachedTo === null) continue;
    if (state.objects[obj.attachedTo]?.zone !== 'battlefield') continue;
    const sets = copiableValues(state, obj).abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'setTypes' &&
        a.static.chosenType === undefined &&
        a.static.additive !== true &&
        a.static.subject.kind === 'attached' &&
        (a.static.types === undefined || a.static.types.includes('land')) &&
        areBasicLandTypes(a.static.subtypes),
    );
    if (sets) setters.push({ source: id, host: obj.attachedTo });
  }
  let found: ReadonlySet<ObjectId> = NONE;
  if (setters.length > 0) {
    const hosts = new Set(setters.map((s) => s.host));
    found = new Set(setters.filter((s) => !hosts.has(s.source)).map((s) => s.host));
  }
  attachedSetCache.set(state.objects, {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    lost: found,
  });
  return found;
}

const groupSetCache = new WeakMap<object, Cached>();

/** The groups of lands the static abilities of the battlefield set to basic land types ("Nonbasic lands are Mountains.", CR 305.7). */
function landGroups(state: GameState): readonly ObjectFilter[] {
  const out: ObjectFilter[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    for (const a of copiableValues(state, obj).abilities) {
      const group = landGroupOf(a);
      if (group !== null) out.push(group);
    }
  }
  return out;
}

/** Whether a land with these card types and supertypes on the battlefield would have its basic land types set by a static ability there (CR 614.12, 305.7). */
export function inSetLandGroup(
  state: GameState,
  types: readonly CardType[],
  supertypes: readonly string[],
): boolean {
  return landGroups(state).some((group) => matchesLandGroup(group, types, supertypes));
}

/** CR 305.7: the permanents a static ability with a group of lands as its subject sets to basic land types. */
export function groupLandTypeSetIds(state: GameState): ReadonlySet<ObjectId> {
  const hit = groupSetCache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit.lost;
  }
  const groups = landGroups(state);
  let found: ReadonlySet<ObjectId> = NONE;
  if (groups.length > 0) {
    const ids = new Set<ObjectId>();
    for (const id of state.battlefield) {
      const obj = state.objects[id];
      if (obj === undefined) continue;
      const c = copiableValues(state, obj).characteristics;
      // A permanent an effect of a resolved spell or ability made a land is one too (CR 613.1d).
      const added = state.continuousEffects.flatMap((e) =>
        e.change.kind === 'setTypes' && e.change.additive === true && e.objects.includes(id)
          ? (e.change.types ?? [])
          : [],
      );
      const types = added.length === 0 ? c.types : [...c.types, ...added];
      if (groups.some((g) => matchesLandGroup(g, types, c.supertypes))) ids.add(id);
    }
    found = ids;
  }
  groupSetCache.set(state.objects, {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    lost: found,
  });
  return found;
}

const landSetByEffects = new WeakMap<readonly ContinuousEffect[], ReadonlySet<ObjectId>>();

/** The objects a continuous effect of the list sets to basic land types, made once for each list. */
function landSetBy(effects: readonly ContinuousEffect[]): ReadonlySet<ObjectId> {
  let ids = landSetByEffects.get(effects);
  if (ids === undefined) {
    ids = landTypeSetIds(effects);
    landSetByEffects.set(effects, ids);
  }
  return ids;
}

const lostByEffects = new WeakMap<readonly ContinuousEffect[], ReadonlySet<ObjectId>>();

/** The objects a `loseAllAbilities` continuous effect of the list names, made once for each list (the list is not changed in place). */
export function effectLostAbilities(effects: readonly ContinuousEffect[]): ReadonlySet<ObjectId> {
  let lost = lostByEffects.get(effects);
  if (lost === undefined) {
    const ids = new Set<ObjectId>();
    for (const e of effects) {
      if (e.change.kind === 'loseAllAbilities') for (const id of e.objects) ids.add(id);
    }
    lost = ids;
    lostByEffects.set(effects, lost);
  }
  return lost;
}
