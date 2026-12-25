/**
 * "Inklings can't attack you or planeswalkers you control." (CR 508.1a, 506.3, D-647): which attack targets a creature may not be declared attacking because of the `cantAttackYou`
 * static abilities on the battlefield. The abilities are read from the derived abilities of the permanents (CR 604.1), so a permanent that lost its abilities restricts nothing; the
 * creatures are matched as filters of the battlefield read for the controller of the permanent as "you", with the permanent as the source (CR 109.4).
 */
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget } from '../state/combat-types';
import { getObject, getSeat, playerToLeftOf, playerToRightOf } from '../state/ops';
import type { GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { defenderOf } from './defending';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { hasRestriction } from './restrictions';
import { matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';

/**
 * CR 101.2, 508.1c (Angelic Arbiter, `opponentsCantAttack`): whether a permanent an opponent of `seat` controls stops every creature of `seat` from being declared as an
 * attacker, because `seat` has cast a spell this turn (`spellsCastThisTurn`, countered ones too). A permanent that lost its abilities stops nobody (`derive`).
 */
export function attackForbiddenByOpponents(state: GameState, seat: SeatId): boolean {
  if (getSeat(state, seat).spellsCastThisTurn === 0) return false;
  for (const id of state.battlefield) {
    const source = getObject(state, id);
    if (controllerOf(state, source) === seat) continue;
    if (!mayHaveStatic(state, source, 'opponentsCantAttack')) continue;
    const bans = derive(state, source).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'opponentsCantAttack',
    );
    if (bans) return true;
  }
  return false;
}

/** The attack targets that `attacker` may not be declared attacking, among `targets`: the players and the planeswalkers of the controllers of the permanents that keep it off. */
export function withoutBannedTargets(
  state: GameState,
  attacker: ObjectId,
  targets: readonly AttackTarget[],
): AttackTarget[] {
  const obj = getObject(state, attacker);
  let allowed = [...targets];
  for (const id of state.battlefield) {
    if (allowed.length === 0) break;
    const source = getObject(state, id);
    for (const a of derive(state, source).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'cantAttackYou') continue;
      // CR 604.1 (Queen Mother Ramonda): "As long as you're the monarch, ...": the ability restricts only while its condition holds.
      if (a.condition !== undefined && !staticConditionHolds(state, a.condition, source)) continue;
      const protectedSeat = controllerOf(state, source);
      const ctx = { controller: protectedSeat, source: id };
      if (!matchesFilter(state, obj, { ...a.static.creatures, zone: 'battlefield' }, ctx)) continue;
      allowed = allowed.filter((t) => {
        if (t.kind === 'player') return t.seat !== protectedSeat;
        if (a.static.kind !== 'cantAttackYou' || a.static.planeswalkers !== true) return true;
        const attacked = getObject(state, t.object);
        return !(
          derive(state, attacked).types.includes('planeswalker') &&
          controllerOf(state, attacked) === protectedSeat
        );
      });
    }
  }
  // CR 508.1a, 508.5 (Serpent of the Endless Sea): "~ can't attack unless defending player controls an Island": the condition is read once for each target, with the player attacked as
  // "you" (the controller of an attacked planeswalker, the protector of an attacked battle); a target whose defending player fails it is left out.
  for (const a of derive(state, obj).abilities) {
    if (a.kind !== 'static' || a.static.kind !== 'restrictionUnless' || a.static.defending !== true)
      continue;
    const { unless } = a.static;
    allowed = allowed.filter((t) => {
      const defender = defenderOf(state, t);
      return (
        defender !== null &&
        evaluateCondition(state, unless, { controller: defender, source: attacker })
      );
    });
  }
  // CR 508.1a, 508.6: "~ can't attack a player it has already attacked this turn": the players this creature was declared attacking earlier this turn (an attack on a planeswalker
  // or a battle is not an attack on a player, so `attackedPlayers` has none for it) are left out; planeswalkers and battles can still be attacked.
  if (hasRestriction(state, obj, 'cantAttackPlayersAlreadyAttacked')) {
    const already = state.turnLog.attackedPlayers
      .filter((a) => a.attacker === attacker)
      .map((a) => a.player);
    allowed = allowed.filter((t) => t.kind !== 'player' || !already.includes(t.seat));
  }
  // CR 508.1a, 506.3 (Xantcha, Sleeper Agent): "can't attack its owner or planeswalkers its owner controls": the player who owns the card (not whoever controls the permanent), and the
  // planeswalkers that player controls, may not be attacked; a battle may.
  if (hasRestriction(state, obj, 'cantAttackOwner')) {
    allowed = allowed.filter((t) => {
      if (t.kind === 'player') return t.seat !== obj.owner;
      const attacked = getObject(state, t.object);
      return !(
        derive(state, attacked).types.includes('planeswalker') &&
        controllerOf(state, attacked) === obj.owner
      );
    });
  }
  // CR 508.1a (Elrond of the White Council): "This creature can't attack its owner": the player who owns it may not be attacked by it (planeswalkers they control still may be).
  if (
    derive(state, obj).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'cantAttackItsOwner',
    )
  ) {
    allowed = allowed.filter((t) => t.kind !== 'player' || t.seat !== obj.owner);
  }
  // CR 508.1a, 611.2c (Chronomantic Escape): "Until your next turn, creatures can't attack you": the creatures the filter matches now may not attack that player.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'creaturesCantAttackPlayer') continue;
    const ctx = { controller: e.change.controller, source: null };
    if (e.change.of !== undefined && controllerOf(state, obj) !== e.change.of) continue;
    if (!matchesFilter(state, obj, { ...e.change.filter, zone: 'battlefield' }, ctx)) continue;
    const protectedSeat = e.change.controller;
    const walkers = e.change.planeswalkers === true;
    const everything = e.change.permanents === true;
    allowed = allowed.filter((t) => {
      if (t.kind === 'player') return t.seat !== protectedSeat;
      // CR 508.1a, 506.3 (Orzhov Advokist): "can't attack you or planeswalkers you control" bars their planeswalkers too.
      if (!walkers && !everything) return true;
      const attacked = getObject(state, t.object);
      // CR 506.3, 508.1a (Willie Lumpkin): "permanents you control" is every permanent that can be attacked, a planeswalker or a battle.
      if (everything) return controllerOf(state, attacked) !== protectedSeat;
      return !(
        derive(state, attacked).types.includes('planeswalker') &&
        controllerOf(state, attacked) === protectedSeat
      );
    });
  }
  // CR 508.1a, 611.2a (Teyo, Geometric Tactician): "each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent": the
  // nearest player still in the game, going left or right, who is not the controller of the attacker. Left and right are the seats as they sit (CR 803.1b), not the turn order, which
  // Aeon Engine can reverse.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'attackOnlyNearest') continue;
    const attackerSeat = controllerOf(state, obj);
    const nearest =
      e.change.direction === 'left'
        ? playerToLeftOf(state, attackerSeat)
        : playerToRightOf(state, attackerSeat);
    allowed = allowed.filter((t) => {
      if (nearest === null) return false;
      if (t.kind === 'player') return t.seat === nearest;
      const attacked = getObject(state, t.object);
      return (
        derive(state, attacked).types.includes('planeswalker') &&
        controllerOf(state, attacked) === nearest
      );
    });
  }
  // CR 508.1a, 604.1 (Mystic Barrier): the same restriction from a static ability, in the direction the permanent last chose; two with different directions both apply (its rulings).
  for (const id of state.battlefield) {
    const barrier = state.objects[id];
    const direction = barrier?.chosen?.direction;
    if (barrier === undefined || direction === undefined) continue;
    const has = derive(state, barrier).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'attackOnlyNearestChosen',
    );
    if (!has) continue;
    const attackerSeat = controllerOf(state, obj);
    const nearest =
      direction === 'left'
        ? playerToLeftOf(state, attackerSeat)
        : playerToRightOf(state, attackerSeat);
    allowed = allowed.filter((t) => {
      if (nearest === null) return false;
      if (t.kind === 'player') return t.seat === nearest;
      const attacked = getObject(state, t.object);
      return (
        derive(state, attacked).types.includes('planeswalker') &&
        controllerOf(state, attacked) === nearest
      );
    });
  }
  // CR 508.1a, 611.2a (Call for Aid): "You can't attack that player this turn": the creatures the player controls now may not attack the players named, whatever the creature is.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'controllerCantAttackPlayers') continue;
    if (controllerOf(state, obj) !== e.change.seat) continue;
    const barred = e.change.players;
    allowed = allowed.filter((t) => t.kind !== 'player' || !barred.includes(t.seat));
  }
  // CR 508.1a (Promise of Loyalty): the continuous effects `cantAttackPlayer` bar their objects from the player and the planeswalkers that player controls.
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'cantAttackPlayer' || !e.objects.includes(attacker)) continue;
    const protectedSeat = e.change.seat;
    const subtype = e.change.planeswalkerSubtype;
    allowed = allowed.filter((t) => {
      if (t.kind === 'player') return subtype !== undefined || t.seat !== protectedSeat;
      const attacked = getObject(state, t.object);
      const derived = derive(state, attacked);
      return !(
        derived.types.includes('planeswalker') &&
        (subtype === undefined || derived.subtypes.includes(subtype)) &&
        controllerOf(state, attacked) === protectedSeat
      );
    });
  }
  return allowed;
}
