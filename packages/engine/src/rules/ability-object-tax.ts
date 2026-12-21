/**
 * "Activated abilities of enchanted creature cost {3} more to activate" (Oppressive Rays; CR 601.2f, 602.2b, 605.1a): the increase of the cost of every activated ability of a
 * permanent, a mana ability included, whoever activates it. `activate-adjust.ts` adds it to the total cost of an activation; `mana-abilities.ts` adds it to the mana cost of a mana
 * ability, which is then paid as any mana ability's mana cost (from the pool, or by the payment planner, CR 605.3a).
 */
import type { ManaAbility } from '../ast/types';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { abilityIncreaseSources } from './derive-statics';
import { matchesFilter } from './select';

/**
 * "Activated abilities of enchanted creature cost {3} more to activate" (Oppressive Rays; CR 601.2f, 602.2b, 605.1a): how much generic mana is added to every activated ability of
 * `object`, a mana ability included, whoever activates it, from the permanents with an `abilityCostIncrease` of `objects` whose filter matches it (read for the controller of that
 * permanent as "you" and with it as the source, so `hostOfSource` is the enchanted creature). The taxes of several permanents add up.
 */
export function objectIncreaseFor(state: GameState, object: GameObject): number {
  if (object.zone !== 'battlefield') return 0;
  let total = 0;
  for (const source of abilityIncreaseSources(state)) {
    if (source.objects === undefined) continue;
    const ctx = { controller: controllerOf(state, source.object), source: source.object.id };
    if (matchesFilter(state, object, { ...source.objects, zone: 'battlefield' }, ctx)) {
      total += source.amount;
    }
  }
  return total;
}

const NUMERIC = /^\d+$/u;

/** The mana ability with the increase of `objectIncreaseFor` added to the generic mana of its mana cost (a mana cost of its own when it has none); the ability itself without one. */
export function taxedManaAbility(
  state: GameState,
  object: GameObject,
  ability: ManaAbility,
): ManaAbility {
  const more = objectIncreaseFor(state, object);
  if (more === 0) return ability;
  const at = ability.cost.findIndex((c) => c.kind === 'mana');
  if (at < 0) {
    return { ...ability, cost: [{ kind: 'mana', symbols: [String(more)] }, ...ability.cost] };
  }
  return {
    ...ability,
    cost: ability.cost.map((c, i) => {
      if (i !== at || c.kind !== 'mana') return c;
      const generic = c.symbols.findIndex((x) => NUMERIC.test(x));
      const symbols =
        generic < 0
          ? [String(more), ...c.symbols]
          : c.symbols.map((x, k) => (k === generic ? String(Number(x) + more) : x));
      return { ...c, symbols };
    }),
  };
}
