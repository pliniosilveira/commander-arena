/**
 * Damage that is increased as it is dealt (CR 614.1a, 614.5, 616.1, 120.3): "If a red source you control would deal damage to an opponent or a
 * permanent an opponent controls, it deals that much damage plus 2 instead." is the replacement `damageBonus` of a permanent on the battlefield, read
 * from the abilities the permanent has now (so "loses all abilities" turns it off, CR 613.1f), for the event as it is at that point of the process
 * (CR 616.1f).
 *
 * `bonusesFor` lists the bonuses that apply to an event, each as a `Bonus` (the permanent and the index of the ability), oldest permanent first. One
 * applies when
 * - it has not been applied to this event already (CR 614.5: each effect gets one opportunity to affect an event), which is why `used` is passed;
 * - something is left of the event (damage of 0 is no event, and damage that is all prevented is no longer replaced);
 * - the recipient is an opponent of the controller of the permanent with the ability, or a creature, planeswalker or battle (CR 120.1) that such an
 *   opponent controls, read for the recipient as it is on the battlefield;
 * - the source matches the filter of the effect, read as the source is or as it last was (`damageSourceMatches`), for the controller of the permanent.
 * The source stays the source (CR 120.3): the extra damage is dealt by the creature or spell, not by the permanent with the ability.
 *
 * `multiplyDamageThisTurn` (Isengard Unleashed, `damage-multiplier.ts`) is the same replacement made by a resolved spell, multiplying the damage of the controller's sources to their opponents and
 * those opponents' permanents, with the effect's own `damageMultiplier` entry instead of a permanent's ability.
 *
 * `damageDouble` ("it deals double that damage to that permanent or player instead", CR 614.1a) is the same replacement with a doubled amount (tripled with `factor`) and no limit on the
 * recipient: any player, creature, planeswalker or battle, the controller's own included (or the opponents' side with `recipients`). `noncombatOnly` leaves combat damage alone for both kinds. Two of them, or one with a `damageBonus`, are ordered by the player
 * dealt the damage (CR 616.1), and the order changes the result (plus 2 then double is not double then plus 2).
 */
import type { Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { GameObject, GameState } from '../state/types';
import { chosenOf } from './chosen';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { isDoubleOnce, onceStillApplies } from './damage-once';
import { derive } from './derive';
import { damageSourceMatches } from './prevention';

type Bonus = Extract<Replacement, { kind: 'damageBonus' | 'damageDouble' }>;

const isBonus = (r: Replacement): r is Bonus =>
  r.kind === 'damageBonus' || r.kind === 'damageDouble';

/** An increase that can be applied to a damage event: the permanent that has it and the index of the ability among the abilities it has now. */
export interface DamageBonus {
  readonly object: ObjectId;
  readonly index: number;
  /** A one-shot doubling (`doubleNextCombatDamage`, Impulsive Maneuvers): the id of the continuous effect, `object` the creature whose damage it doubles; `index` is -1. */
  readonly effect?: string;
}

/** The stable key of a bonus: the answer to the question asks for it, so it must not change between a question and its replay. */
export const bonusKey = (b: DamageBonus): string =>
  b.effect === undefined ? `bonus:${b.object}:${b.index}` : `bonus:effect:${b.effect}`;

/** False only when the permanent certainly has no such effect in any layer (its copiable abilities hold none): the cheap test before deriving it. */
function mayAdd(state: GameState, obj: GameObject): boolean {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return false;
  return copiableValues(state, obj).abilities.some(
    (a) => a.kind === 'replacement' && isBonus(a.replacement),
  );
}

/** "An opponent or a permanent an opponent controls": CR 120.1, damage is dealt to a creature, a planeswalker, a battle or a player. */
function isOpponentSide(state: GameState, owner: SeatId, to: DamageRecipient): boolean {
  if (to.kind === 'player') return to.seat !== owner;
  const recipient = state.objects[to.id];
  if (recipient === undefined || recipient.zone !== 'battlefield') return false;
  const types = derive(state, recipient).types;
  if (!types.includes('creature') && !types.includes('planeswalker') && !types.includes('battle')) {
    return false;
  }
  return controllerOf(state, recipient) !== owner;
}

/** "The chosen player or a permanent they control" (CR 607.2d, 120.1): the player the permanent chose as it entered, or a creature, planeswalker or battle that player controls. */
function isChosenSide(state: GameState, chosen: SeatId, to: DamageRecipient): boolean {
  if (to.kind === 'player') return to.seat === chosen;
  const recipient = state.objects[to.id];
  if (recipient === undefined || recipient.zone !== 'battlefield') return false;
  const types = derive(state, recipient).types;
  if (!types.includes('creature') && !types.includes('planeswalker') && !types.includes('battle')) {
    return false;
  }
  return controllerOf(state, recipient) === chosen;
}

/** The bonuses that apply to `event` as it is now, oldest permanent first (the file comment). */
export function bonusesFor(
  state: GameState,
  event: {
    readonly source: ObjectId;
    readonly to: DamageRecipient;
    readonly amount: number;
    readonly combat?: boolean;
  },
  used: readonly string[],
): readonly DamageBonus[] {
  if (event.amount <= 0) return [];
  const found: { bonus: DamageBonus; timestamp: number }[] = [];
  // CR 614.1a, 615.8, 510.2 (Impulsive Maneuvers): "the next time that creature would deal combat damage this turn, it deals double that damage instead": the combat damage of the creature, in the
  // step it was first doubled in or while it has not been yet.
  if (event.combat === true) {
    for (const e of state.continuousEffects) {
      if (!isDoubleOnce(e) || !e.change.sources.includes(event.source)) continue;
      if (!onceStillApplies(state, e.change.spentAt)) continue;
      const bonus = { object: event.source, index: -1, effect: e.id };
      if (used.includes(bonusKey(bonus))) continue;
      found.push({ bonus, timestamp: e.timestamp });
    }
  }
  // CR 614.1a, 614.5 (Isengard Unleashed): "if a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead":
  // each resolved effect applies once to an event, for the damage a source of its controller matching the filter deals to that controller's opponents and their permanents.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'damageMultiplier') continue;
    const { controller, sources, toPlayer } = e.change;
    const bonus = { object: event.source, index: -1, effect: e.id };
    if (used.includes(bonusKey(bonus))) continue;
    // Lightning, Army of One (CR 120.1): "to that player or a permanent that player controls".
    if (toPlayer !== undefined) {
      if (!isChosenSide(state, toPlayer, event.to)) continue;
    } else if (!isOpponentSide(state, controller, event.to)) continue;
    if (sources !== undefined && !damageSourceMatches(state, event.source, sources, controller)) {
      continue;
    }
    found.push({ bonus, timestamp: e.timestamp });
  }
  for (const id of state.battlefield) {
    const owner = state.objects[id];
    if (owner === undefined || !mayAdd(state, owner)) continue;
    const abilities = derive(state, owner).abilities;
    const controller = controllerOf(state, owner);
    abilities.forEach((a, index) => {
      if (a.kind !== 'replacement' || !isBonus(a.replacement)) return;
      const bonus = { object: id, index };
      if (used.includes(bonusKey(bonus))) return;
      const effect: Bonus = a.replacement;
      // CR 120.2b: "noncombat damage" leaves out combat damage; "to an opponent" leaves out the permanents an opponent controls.
      if (effect.noncombatOnly === true && event.combat === true) return;
      // CR 120.2a (The Sound of Drums): "would deal combat damage".
      if (effect.kind === 'damageDouble' && effect.combatOnly === true && event.combat !== true)
        return;
      if (effect.kind === 'damageBonus') {
        if (effect.opponentPlayersOnly === true && event.to.kind !== 'player') return;
        // Ojer Axonil: only an amount less than the power of the permanent, as the damage is now (CR 614.1a, 616.1f).
        if (
          typeof effect.amount === 'object' &&
          effect.amount.kind === 'atLeastThisPower' &&
          event.amount >= thisPowerOf(state, owner)
        ) {
          return;
        }
        // Fated Firepower: with no counter of the kind the bonus adds nothing, so there is nothing to order.
        if (bonusAmount(state, owner, effect.amount) === 0) return;
      }
      // CR 102.2: "to an opponent" (`opponentPlayers`) is a player who is not the controller, at any number of seats; "or a permanent an opponent controls" adds theirs.
      if (effect.kind === 'damageDouble' && effect.recipients === 'opponentPlayers') {
        if (event.to.kind !== 'player' || event.to.seat === controller) return;
      }
      // CR 607.2d (Sawhorn Nemesis): "the chosen player or a permanent they control": the player this permanent chose as it entered; none chosen, nothing is doubled.
      if (effect.kind === 'damageDouble' && effect.recipients === 'chosenPlayer') {
        const chosen = chosenOf(state, id)?.player;
        if (chosen === undefined || !isChosenSide(state, chosen, event.to)) return;
      }
      // CR 607.2d (Bitter Feud): a source one chosen player controls, dealing damage to the other chosen player or a permanent they control; none chosen, nothing is doubled.
      if (effect.kind === 'damageDouble' && effect.recipients === 'betweenChosenPlayers') {
        const players = chosenOf(state, id)?.players;
        if (players === undefined) return;
        const [a, b] = players;
        const controls = (seat: SeatId) =>
          damageSourceMatches(state, event.source, { controller: 'you' }, seat);
        const between =
          (controls(a) && isChosenSide(state, b, event.to)) ||
          (controls(b) && isChosenSide(state, a, event.to));
        if (!between) return;
      }
      if (
        ((effect.kind === 'damageDouble' &&
          (effect.recipients === undefined ||
            effect.recipients === 'chosenPlayer' ||
            effect.recipients === 'betweenChosenPlayers')) ||
        // CR 614.1a (Tor Wauki the Younger): "to a permanent or player": any recipient, the controller's own side included.
        (effect.kind === 'damageBonus' && effect.anyRecipient === true)
          ? true
          : isOpponentSide(state, controller, event.to)) &&
        damageSourceMatches(state, event.source, effect.sources, controller, id)
      ) {
        found.push({ bonus, timestamp: owner.timestamp });
      }
    });
  }
  // CR 613.7: oldest first; the same permanent's abilities in the order it has them.
  return found
    .sort(
      (a, b) =>
        a.timestamp - b.timestamp ||
        (a.bonus.object < b.bonus.object ? -1 : a.bonus.object > b.bonus.object ? 1 : 0) ||
        a.bonus.index - b.bonus.index,
    )
    .map((f) => f.bonus);
}

/** The damage after the bonus, for an event of `amount` (a bonus adds to it, a doubling doubles it); `amount` itself when the permanent no longer has the ability. */
export function bonusApplied(state: GameState, bonus: DamageBonus, amount: number): number {
  if (bonus.effect !== undefined) {
    const effect = state.continuousEffects.find((e) => e.id === bonus.effect);
    if (effect?.change.kind === 'damageMultiplier') return amount * effect.change.multiplier;
    return effect === undefined ? amount : amount * 2;
  }
  const owner = state.objects[bonus.object];
  if (owner === undefined) return amount;
  const a = derive(state, owner).abilities[bonus.index];
  if (a?.kind !== 'replacement') return amount;
  // CR 701.10g: double is twice the damage; "triple" (Fiery Emancipation) is three times.
  if (a.replacement.kind === 'damageDouble') return amount * (a.replacement.factor ?? 2);
  if (a.replacement.kind !== 'damageBonus') return amount;
  const extra = a.replacement.amount;
  if (typeof extra === 'object' && extra.kind === 'atLeastThisPower') {
    return Math.max(amount, thisPowerOf(state, owner));
  }
  return amount + bonusAmount(state, owner, extra);
}

/**
 * The extra damage of a `damageBonus`: its number, the power of the permanent with the ability as it is now (Hawkeye, Young Avenger), or the number of counters of
 * a kind on it (Fated Firepower; CR 614.1a).
 */
function bonusAmount(
  state: GameState,
  owner: GameObject,
  amount: Extract<Bonus, { kind: 'damageBonus' }>['amount'],
): number {
  if (typeof amount === 'number') return amount;
  if (amount.kind === 'thisCounters') return owner.counters[amount.counter] ?? 0;
  return thisPowerOf(state, owner);
}

/** The power of the permanent with the ability as it is now, never less than 0. */
function thisPowerOf(state: GameState, owner: GameObject): number {
  return Math.max(0, derive(state, owner).power ?? 0);
}

/** The words of a card for the bonus, as the player ordering the effects reads them (CR 616.1): how much more damage, or "double". */
export function bonusWords(state: GameState, bonus: DamageBonus): string {
  if (bonus.effect !== undefined) {
    const change = state.continuousEffects.find((e) => e.id === bonus.effect)?.change;
    return change?.kind === 'damageMultiplier' && change.multiplier === 3
      ? 'Deal triple damage'
      : change?.kind === 'damageMultiplier'
        ? `Deal ${change.multiplier} times the damage`
        : 'Deal double damage';
  }
  const owner = state.objects[bonus.object];
  const a = owner === undefined ? undefined : derive(state, owner).abilities[bonus.index];
  if (a?.kind === 'replacement' && a.replacement.kind === 'damageDouble')
    return a.replacement.factor === 3 ? 'Deal triple damage' : 'Deal double damage';
  if (owner !== undefined && a?.kind === 'replacement' && a.replacement.kind === 'damageBonus') {
    const { amount } = a.replacement;
    if (typeof amount === 'object' && amount.kind === 'atLeastThisPower') {
      return `Deal ${thisPowerOf(state, owner)} damage instead`;
    }
    return `Deal ${bonusAmount(state, owner, amount)} more damage`;
  }
  return 'Deal 0 more damage';
}
