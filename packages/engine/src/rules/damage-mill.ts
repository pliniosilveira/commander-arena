/**
 * Damage that is replaced by milling (CR 614.1a, 120.3, 510.2, 701.17a): "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards."
 * is the replacement `damageMill` of a permanent on the battlefield, read from the abilities the permanent has now (so "loses all abilities" turns it off, CR 613.1f), for the
 * event as it is at that point of the process (CR 616.1f).
 *
 * `millsFor` lists the effects that apply to an event, oldest permanent first. One applies when
 * - it has not been applied to this event already (CR 614.5), which is why `used` is passed;
 * - something is left of the event (damage of 0 is no event, and damage that is all prevented or already replaced is not replaced again: two Undead Alchemists mill once);
 * - the recipient is a player (any player, the controller's own included: "to a player");
 * - the source is the permanent itself when the effect says "~ would deal" (`itself`);
 * - the damage is combat damage when the effect says so (`combatOnly`);
 * - the source matches the filter of the effect, read as the source is or as it last was (`damageSourceMatches`), for the controller of the permanent with the ability.
 *
 * Applying it (`damage-order.ts`) leaves nothing of the event: the damage is not dealt, so nothing it would do happens (CR 120.3: no life loss, no lifelink, no commander damage and no
 * "deals combat damage to a player" trigger), and the damaged player mills the amount the event had (`dealDamageAsking` runs the rider).
 */
import type { ObjectId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { damageSourceMatches } from './prevention';

/** A replacement of damage by milling that can be applied to a damage event: the permanent that has it and the index of the ability among the abilities it has now. */
export interface DamageMill {
  readonly object: ObjectId;
  readonly index: number;
  /** The permanent also gets that many counters of this kind (Szadek). */
  readonly counters?: '+1/+1';
}

/** The stable key of a mill replacement: the answer to the question asks for it, so it must not change between a question and its replay. */
export const millKey = (m: DamageMill): string => `mill:${m.object}:${m.index}`;

/** False only when the permanent certainly has no such effect in any layer (its copiable abilities hold none): the cheap test before deriving it. */
function mayHave(state: GameState, obj: GameObject): boolean {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return false;
  return copiableValues(state, obj).abilities.some(
    (a) => a.kind === 'replacement' && a.replacement.kind === 'damageMill',
  );
}

/** The mill replacements that apply to `event` as it is now, oldest permanent first (the file comment). */
export function millsFor(
  state: GameState,
  event: {
    readonly source: ObjectId;
    readonly to: DamageRecipient;
    readonly amount: number;
    readonly combat: boolean;
  },
  used: readonly string[],
): readonly DamageMill[] {
  if (event.amount <= 0 || event.to.kind !== 'player') return [];
  const found: { mill: DamageMill; timestamp: number }[] = [];
  for (const id of state.battlefield) {
    const owner = state.objects[id];
    if (owner === undefined || !mayHave(state, owner)) continue;
    const controller = controllerOf(state, owner);
    derive(state, owner).abilities.forEach((a, index) => {
      if (a.kind !== 'replacement' || a.replacement.kind !== 'damageMill') return;
      const mill = { object: id, index };
      if (used.includes(millKey(mill))) return;
      // "If ~ would deal combat damage": only the damage of the permanent with the ability.
      if (a.replacement.itself === true && event.source !== id) return;
      // CR 120.2a: "combat damage" leaves out the damage of spells and abilities.
      if (a.replacement.combatOnly === true && !event.combat) return;
      if (!damageSourceMatches(state, event.source, a.replacement.sources, controller, id)) return;
      found.push({
        mill:
          a.replacement.counters === undefined
            ? mill
            : { ...mill, counters: a.replacement.counters },
        timestamp: owner.timestamp,
      });
    });
  }
  // CR 613.7: oldest first; the same permanent's abilities in the order it has them.
  return found
    .sort(
      (a, b) =>
        a.timestamp - b.timestamp ||
        (a.mill.object < b.mill.object ? -1 : a.mill.object > b.mill.object ? 1 : 0) ||
        a.mill.index - b.mill.index,
    )
    .map((f) => f.mill);
}
