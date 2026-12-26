/**
 * A cheap "can this permanent have a static ability of this kind?" for the rules that scan the whole battlefield for one kind of static
 * ability ("You have hexproof", "You have no maximum hand size") and would otherwise derive every permanent for it. The abilities
 * `derive` gives an object are its copiable abilities with their keyword expansions, plus what layer 6 adds: keywords, the keyword
 * expansions of Exalted and Prowess (triggered), and the abilities a static `grantAbility` gives, which are mana, activated or
 * triggered, never static (D-099, D-151), and the alternative-cost abilities (triggered or keyword), and (D-275) the static abilities an effect
 * gave the object, which the check reads from the continuous effects on it; "loses all abilities" only removes. So an object whose copiable
 * abilities and their expansions hold no static ability of the kind and that no effect gave one cannot have one after any layer, and the answer
 * needs no `derive`. A `true` answer means "maybe": the caller still derives.
 */
import type { Ability, StaticEffect } from '../ast/types';
import type { GameObject, GameState } from '../state/types';
import { copiableValues } from './copiable';
import { expandKeywords } from './derive-keywords';
import { effectsOn } from './effects-on';

/** False only when `obj` certainly has no static ability of `kind` as `derive` reads it, in any layer. */
export function mayHaveStatic(
  state: GameState,
  obj: GameObject,
  kind: StaticEffect['kind'],
): boolean {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return false;
  // D-275 (CR 611.2a, 613.1f): an effect that gave the object the static ability, for good.
  for (const e of effectsOn(state, obj.id)) {
    if (
      e.change.kind === 'grantAbility' &&
      e.change.ability.kind === 'static' &&
      e.change.ability.static.kind === kind
    ) {
      return true;
    }
  }
  return printedKinds(copiableValues(state, obj).abilities).has(kind);
}

const kindsOfAbilities = new WeakMap<readonly Ability[], ReadonlySet<StaticEffect['kind']>>();

/** The kinds of static ability a list of abilities has, keywords expanded; made once for each list, which is never changed. */
function printedKinds(abilities: readonly Ability[]): ReadonlySet<StaticEffect['kind']> {
  let kinds = kindsOfAbilities.get(abilities);
  if (kinds === undefined) {
    const found = new Set<StaticEffect['kind']>();
    for (const a of expandKeywords(abilities)) if (a.kind === 'static') found.add(a.static.kind);
    kinds = found;
    kindsOfAbilities.set(abilities, kinds);
  }
  return kinds;
}

const holders = new WeakMap<GameState, ReadonlyMap<StaticEffect['kind'], GameObject[]>>();

const NONE: readonly GameObject[] = [];

/** For each kind of static ability, the permanents that may have it (`mayHaveStatic`), in battlefield order. */
function holdersByKind(state: GameState): ReadonlyMap<StaticEffect['kind'], GameObject[]> {
  const byKind = new Map<StaticEffect['kind'], GameObject[]>();
  const add = (kind: StaticEffect['kind'], obj: GameObject): void => {
    const found = byKind.get(kind);
    if (found === undefined) byKind.set(kind, [obj]);
    else if (found[found.length - 1] !== obj) found.push(obj);
  };
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    if (obj.card === null && obj.token === null && obj.copyOf === undefined) continue;
    for (const e of effectsOn(state, obj.id)) {
      if (e.change.kind === 'grantAbility' && e.change.ability.kind === 'static') {
        add(e.change.ability.static.kind, obj);
      }
    }
    for (const kind of printedKinds(copiableValues(state, obj).abilities)) add(kind, obj);
  }
  return byKind;
}

/**
 * The permanents on the battlefield that may have a static ability of `kind` (`mayHaveStatic`), in battlefield order. Legality checks and the
 * view ask about many kinds against the same state, so the battlefield is scanned once for all of them: a state is never changed in place.
 */
export function permanentsThatMayHaveStatic(
  state: GameState,
  kind: StaticEffect['kind'],
): readonly GameObject[] {
  let byKind = holders.get(state);
  if (byKind === undefined) {
    byKind = holdersByKind(state);
    holders.set(state, byKind);
  }
  return byKind.get(kind) ?? NONE;
}

/**
 * Whether some permanent on the battlefield has a static `grantAbility` that gives a static ability of `kind` ("Enchanted creature has \"You have no maximum hand size\"", CR 402.2, 604.1,
 * 613.1f). `mayHaveStatic` cannot see such an ability on the permanent that receives it (the grant is made in layer 6, from another permanent), so a rule that scans for the kind
 * derives every permanent while this is true. A `true` answer means "maybe": the caller still derives.
 */
export function anyGrantsStatic(state: GameState, kind: StaticEffect['kind']): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    if (obj.card === null && obj.token === null && obj.copyOf === undefined) continue;
    for (const a of copiableValues(state, obj).abilities) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'grantAbility' &&
        a.static.ability.kind === 'static' &&
        a.static.ability.static.kind === kind
      ) {
        return true;
      }
    }
  }
  return false;
}
