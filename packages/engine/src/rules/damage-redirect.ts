/**
 * Redirection effects on a damage event (CR 614.9, D-192): "All damage that would be dealt to you and other permanents you control is dealt
 * to this creature instead" is the replacement `redirectDamage` of a creature on the battlefield, read from the abilities the creature has
 * now (so "loses all abilities" turns it off, CR 613.1f), for the event as it is at that point of the process (CR 616.1f).
 *
 * `redirectsFor` lists the redirections that apply to damage that would be dealt to `to`, each as a `Redirect` (the creature and the index of
 * the ability), oldest creature first. One applies when
 * - it has not been applied to this event already (CR 614.5: it gets one opportunity to affect an event or the modified events that replace
 *   it), which is why `used` is passed;
 * - the creature that would get the damage is on the battlefield and is a creature (CR 614.9), and is not the recipient itself (the text says
 *   "other");
 * - the recipient matches: the controller of the creature for `you`, a permanent the filter describes (read for the controller of the creature,
 *   as the permanent is on the battlefield) for `permanents`; a recipient that is a permanent must still be a creature, a planeswalker or a
 *   battle (CR 614.9: damage is only dealt to those and to players).
 * The damage is then dealt by the same source to the creature (CR 120.3), which `damage.ts` does with the recipient that settling returns.
 */
import type { Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import { getSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { derive } from './derive';
import { damageSourceMatches } from './prevention';
import { matchesFilter } from './select';
import { objectOrLki } from './source-info';

type Redirection = Extract<Replacement, { kind: 'redirectDamage' }>;

/** A redirection effect that can be applied to a damage event: the creature that has it and the index of the ability among the abilities it has now. */
export interface Redirect {
  /** The creature, planeswalker or battle the damage is dealt to instead. */
  readonly object: ObjectId;
  readonly index: number;
  /** Set when the damage goes to the permanent an Aura is attached to (`to: 'attached'`, Pariah): the Aura with the ability, which `object` is not. */
  readonly owner?: ObjectId;
  /** Set for a redirection effect of a resolved spell or ability (`redirectDamageTo`, Gideon's Sacrifice): the id of its continuous effect. `index` is then -1. */
  readonly effect?: string;
  /**
   * Set when the damage goes to a player (`to: 'sourceController'`, Harsh Judgment): the controller of the source, who is dealt the damage instead. `object` is then the permanent with the
   * ability, not a recipient.
   */
  readonly player?: SeatId;
}

/** The permanent whose ability the redirection is: the Aura of an attached redirection, else the creature that gets the damage. */
export const ownerOf = (r: Redirect): ObjectId => r.owner ?? r.object;

/** The stable key of a redirection: the answer to the question asks for it, so it must not change between a question and its replay. */
export const redirectKey = (r: Redirect): string =>
  r.effect !== undefined
    ? `redirect:effect:${r.effect}`
    : r.owner !== undefined
      ? `redirect:attached:${r.owner}:${r.index}`
      : `redirect:${r.object}:${r.index}`;

/** False only when the permanent certainly has no redirection in any layer (its copiable abilities hold none): the cheap test before deriving it. */
function mayRedirect(state: GameState, obj: GameObject): boolean {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return false;
  return copiableValues(state, obj).abilities.some(
    (a) => a.kind === 'replacement' && a.replacement.kind === 'redirectDamage',
  );
}

/** CR 614.9: damage is dealt to a creature, a planeswalker, a battle or a player; a permanent that is none of them cannot be the recipient of a redirection. */
function canBeDealtDamage(state: GameState, obj: GameObject): boolean {
  const types = derive(state, obj).types;
  return types.includes('creature') || types.includes('planeswalker') || types.includes('battle');
}

function covers(
  state: GameState,
  r: Redirection,
  owner: GameObject,
  to: DamageRecipient,
  recipient: GameObject | undefined,
): boolean {
  if (to.kind === 'player') return r.you && to.seat === controllerOf(state, owner);
  if (recipient === undefined || r.permanents === undefined) return false;
  return matchesFilter(
    state,
    recipient,
    { ...r.permanents, zone: 'battlefield' },
    { controller: controllerOf(state, owner), source: owner.id },
  );
}

/**
 * "If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead." (Harsh Judgment, CR 614.9, 120.3): the player the damage
 * goes to, or null when the effect does not apply. It applies to damage dealt to the controller of the permanent with the ability, as a player, by a source the filter matches (read as the
 * source is, or as it last was, CR 113.7a; for the controller of the permanent, whose choice "of the chosen color" reads). The new recipient is the controller of the source (CR 108.4); when
 * that is the player already dealt the damage nothing would change, and when that player has left the game the effect does nothing (CR 614.9).
 */
function sourceControllerRedirect(
  state: GameState,
  r: Redirection,
  owner: GameObject,
  to: DamageRecipient,
  source: ObjectId | undefined,
): SeatId | null {
  if (to.kind !== 'player' || source === undefined || r.sources === undefined) return null;
  const controller = controllerOf(state, owner);
  if (to.seat !== controller) return null;
  if (!damageSourceMatches(state, source, r.sources, controller, owner.id)) return null;
  const from = objectOrLki(state, source);
  if (from === null) return null;
  const seat = controllerOf(state, from);
  if (seat === to.seat || getSeat(state, seat).hasLost) return null;
  return seat;
}

/** The redirections that apply to damage that would be dealt to `to`, oldest first (the file comment). */
export function redirectsFor(
  state: GameState,
  to: DamageRecipient,
  used: readonly string[],
  source?: ObjectId,
): readonly Redirect[] {
  const recipient = to.kind === 'object' ? state.objects[to.id] : undefined;
  if (to.kind === 'object') {
    if (recipient === undefined || recipient.zone !== 'battlefield') return [];
    if (!canBeDealtDamage(state, recipient)) return [];
  }
  const found: { redirect: Redirect; timestamp: number }[] = [];
  for (const id of state.battlefield) {
    if (to.kind === 'object' && to.id === id) continue;
    const owner = state.objects[id];
    if (owner === undefined || !mayRedirect(state, owner)) continue;
    const derived = derive(state, owner);
    const isCreature = derived.types.includes('creature');
    derived.abilities.forEach((a, index) => {
      if (a.kind !== 'replacement' || a.replacement.kind !== 'redirectDamage') return;
      let redirect: Redirect = { object: id, index };
      if (a.replacement.to === 'sourceController') {
        const seat = sourceControllerRedirect(state, a.replacement, owner, to, source);
        if (seat === null) return;
        redirect = { object: id, index, player: seat };
        if (!used.includes(redirectKey(redirect))) {
          found.push({ redirect, timestamp: owner.timestamp });
        }
        return;
      }
      if (a.replacement.to === 'attached') {
        // CR 614.9 (Pariah): the damage is dealt to the permanent the Aura is attached to; it does nothing when that is no longer on the battlefield
        // or no longer a creature, planeswalker or battle. CR 303.4: an Aura that is not attached to a permanent does nothing.
        const host = owner.attachedTo === null ? undefined : state.objects[owner.attachedTo];
        if (host === undefined || host.zone !== 'battlefield' || !canBeDealtDamage(state, host)) {
          return;
        }
        if (to.kind === 'object' && to.id === host.id) return;
        redirect = { object: host.id, index, owner: id };
      } else if (!isCreature) {
        // CR 614.9: it does nothing when the creature that would get the damage is no longer a creature.
        return;
      }
      if (used.includes(redirectKey(redirect))) return;
      if (covers(state, a.replacement, owner, to, recipient)) {
        found.push({ redirect, timestamp: owner.timestamp });
      }
    });
  }
  // CR 614.9 (Gideon's Sacrifice): the redirection effects of resolved spells and abilities, each for the controller of the effect and the other permanents they control.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'redirectDamage') continue;
    const { controller, target, permanents } = e.change;
    const redirect = { object: target, index: -1, effect: e.id };
    if (used.includes(redirectKey(redirect))) continue;
    if (to.kind === 'object' && to.id === target) continue;
    // CR 614.9: it does nothing when the permanent is no longer on the battlefield, or no longer a creature, planeswalker or battle.
    const chosen = state.objects[target];
    if (chosen === undefined || chosen.zone !== 'battlefield' || !canBeDealtDamage(state, chosen)) {
      continue;
    }
    // Heroic Sacrifice (CR 614.9): "you and creatures you control" covers only the permanents the filter describes (read for the controller of the effect).
    const covered =
      to.kind === 'player'
        ? to.seat === controller
        : recipient !== undefined &&
          controllerOf(state, recipient) === controller &&
          (permanents === undefined ||
            matchesFilter(
              state,
              recipient,
              { ...permanents, zone: 'battlefield' },
              { controller, source: null },
            ));
    if (covered) found.push({ redirect, timestamp: e.timestamp });
  }
  // CR 613.7: oldest first; the same creature's abilities in the order it has them.
  return found
    .sort(
      (a, b) =>
        a.timestamp - b.timestamp ||
        (ownerOf(a.redirect) < ownerOf(b.redirect)
          ? -1
          : ownerOf(a.redirect) > ownerOf(b.redirect)
            ? 1
            : 0) ||
        a.redirect.index - b.redirect.index,
    )
    .map((f) => f.redirect);
}
