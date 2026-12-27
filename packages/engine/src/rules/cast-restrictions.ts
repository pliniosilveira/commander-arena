/**
 * "You can't cast ~ during your first, second, or third turns of the game" (CR 101.2, 601.2; D-149): the `cantCastThis` ability of a card
 * says when it can't be cast. It is checked wherever the engine decides whether a card can be cast, so a cast of any kind (from the hand,
 * the command zone, with an alternative cost, for free as an effect resolves) obeys it: "can't" beats "can" (CR 101.2).
 */

import type { CardType } from '../characteristics';
import type { SeatId } from '../ids';
import { definitionOf, printedCard } from '../state/ops';
import type { GameObject, GameState, StackData } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { castFromGraveyardOrLibraryForbidden } from './global-statics';
import { printedFaceOf } from './layouts';
import { castIsLocked } from './player-lock';
import { mayHaveStatic, permanentsThatMayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';

/**
 * `spell` as it would be on the stack with `x` announced (CR 202.3e: an {X} in the mana cost is the number announced while the object is a spell on the stack, so
 * the mana value of a spell about to be cast is read with the X it would be cast with). A spell that is on the stack already keeps what it has and gets the X.
 */
export function withAnnouncedX(spell: GameObject, x: number): GameObject {
  if (x === 0 && spell.stack === null) return spell;
  const stack: StackData = spell.stack ?? {
    kind: 'spell',
    source: null,
    abilityIndex: null,
    ability: null,
    chosenTargets: [],
    x: null,
    chosenModes: [],
    castFromCommandZone: false,
    kicked: false,
    flashback: false,
  };
  return { ...spell, stack: { ...stack, x } };
}

/**
 * CR 601.2a: whether `seat` casts `spell` from their own hand. `spell` is the card as it would be on the stack (`castAs` gives it that zone), so where it is cast from is
 * read from the object itself: the zone the card is in before it moves (`canCast`), or the one the spell remembers once it is on the stack (the announcement of X).
 * Another player's hand is not "their hand" (Drannith Magistrate).
 */
function castFromOwnHand(state: GameState, seat: SeatId, spell: GameObject): boolean {
  const obj = state.objects[spell.id] ?? spell;
  return originZone(state, spell) === 'hand' && obj.owner === seat;
}

/** The zone the spell is being cast from. */
function originZone(state: GameState, spell: GameObject): string | undefined {
  const obj = state.objects[spell.id] ?? spell;
  return obj.zone === 'stack' ? obj.stack?.castFrom : obj.zone;
}

/** CR 508.1: whether `seat` has declared an attacker this turn. */
const attackedThisTurn = (state: GameState, seat: SeatId): boolean =>
  state.turnLog.attackedWith.some((a) => a.seat === seat);

/**
 * CR 101.2, 604.1, 601.2 (D-282): whether a static ability `opponentsCantCastSpells` of a permanent that `seat` does not control, or a static ability `playersCantCastSpells` of any
 * permanent (Archon of Valor's Reach: "Players can't cast spells of the chosen type", the controller of the permanent too), describes `spell`, as it would be on the stack with `x`
 * announced. A permanent that lost its abilities has none (`derive`); every way of casting asks (`canCast`, `canCastDuringResolution`, the announcement of X). "The chosen type"
 * (CR 607.2d) is what the permanent chose as it entered. This is decided before any cost is paid (CR 601.2, 101.2), so the spell is not offered at all.
 */
function forbiddenBySpellFilter(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  x: number,
): boolean {
  let described: GameObject | undefined;
  const stopOpponents = permanentsThatMayHaveStatic(state, 'opponentsCantCastSpells');
  const stopPlayers = permanentsThatMayHaveStatic(state, 'playersCantCastSpells');
  if (stopOpponents.length === 0 && stopPlayers.length === 0) return false;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const isCasterOwn = controllerOf(state, obj) === seat;
    const mayStopOpponents = !isCasterOwn && stopOpponents.includes(obj);
    const mayStopPlayers = stopPlayers.includes(obj);
    if (!mayStopOpponents && !mayStopPlayers) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static') continue;
      const effect = a.static;
      // The opponents' kind is for an opponent of the controller only; the players' kind is for everyone (CR 101.2).
      if (effect.kind === 'opponentsCantCastSpells') {
        // CR 500.1, 506.1 (Marisi): "during combat" is the combat phase of any turn.
        if (
          isCasterOwn ||
          (effect.casters === 'attackedThisTurn' && !attackedThisTurn(state, seat)) ||
          (effect.fromOutsideOwnHand === true && castFromOwnHand(state, seat, spell))
        )
          continue;
      } else if (effect.kind !== 'playersCantCastSpells') {
        continue;
      }
      // CR 500.1, 506.1 (Marisi, Basandra): "during combat" is the combat phase of any turn.
      if (effect.during === 'combat' && state.turn.phase !== 'combat') continue;
      if (a.condition !== undefined && !staticConditionHolds(state, a.condition, obj)) continue;
      described ??= withAnnouncedX(spell, x);
      if (
        matchesFilter(
          state,
          described,
          { ...effect.spells, zone: 'stack' },
          {
            controller: controllerOf(state, obj),
            source: obj.id,
            ...(obj.chosen === undefined ? {} : { sourceChosen: obj.chosen }),
          },
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * CR 101.2, 604.1, 601.2 (Deafening Silence): whether a static ability `castLimitPerTurn` of a permanent, whoever controls it, stops `seat` from casting `spell`: the spell is of
 * the kind the ability describes (the card types it has as it would be cast) and `seat` has cast `max` of that kind already this turn. The earlier spells are those of
 * `turnLog.castSpells`, all of the turn, whether or not the permanent was on the battlefield then and whether or not they were countered; a copy is not cast (CR 707.10).
 */
function forbiddenByCastLimit(state: GameState, seat: SeatId, spell: GameObject): boolean {
  let types: readonly CardType[] | undefined;
  for (const obj of permanentsThatMayHaveStatic(state, 'castLimitPerTurn')) {
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'castLimitPerTurn' ||
        (a.condition !== undefined && !staticConditionHolds(state, a.condition, obj))
      ) {
        continue;
      }
      const { ofTypes, notOfTypes, max, players } = a.static;
      // CR 303.4m (Curse of Exhaustion): "Enchanted player can't cast ...": only the player the Aura is attached to.
      if (players === 'enchantedPlayer' && obj.attachedToPlayer !== seat) continue;
      const kindOf = (cardTypes: readonly CardType[]): boolean =>
        (ofTypes === undefined || cardTypes.some((t) => ofTypes.includes(t))) &&
        (notOfTypes === undefined || !cardTypes.some((t) => notOfTypes.includes(t)));
      types ??= derive(state, spell).types;
      if (!kindOf(types)) continue;
      const cast = state.turnLog.castSpells.filter((s) => s.seat === seat && kindOf(s.types));
      if (cast.length >= max) return true;
    }
  }
  return false;
}

/**
 * CR 101.2, 307.1, 604.1 (Teferi, Time Raveler): "Each opponent can cast spells only any time they could cast a sorcery": whether a permanent that `seat` does not control
 * says so now. The caller decides whether this is such a time: a main phase of `seat` with an empty stack, and never while an effect resolves (CR 608.2g).
 */
export function castHeldToSorceryTiming(state: GameState, seat: SeatId): boolean {
  return permanentsThatMayHaveStatic(state, 'opponentsCastAtSorcerySpeed').some(
    (obj) =>
      controllerOf(state, obj) !== seat &&
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'opponentsCastAtSorcerySpeed',
      ),
  );
}

/**
 * The least X (CR 107.3a) with which `seat` may cast `spell` as far as the restrictions on who may cast what go (D-282: "Your opponents can't cast spells with mana
 * value 3 or less" is read with the mana value the announced X gives the spell, CR 202.3e), or null when no X does. 0 for a spell with no {X} in its mana cost
 * and no restriction, which is all of them but those a static ability describes. `hasX` says whether the cost has an {X}; only then is more than 0 tried.
 */
export function leastAllowedX(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  hasX: boolean,
): number | null {
  const top = hasX ? MOST_RESTRICTED_X : 0;
  for (let x = 0; x <= top; x += 1) {
    if (!castForbiddenByOpponentsPermanent(state, seat, spell, x)) return x;
  }
  return null;
}

/** The greatest X tried for a restriction: one that no X below it leaves untouched is not cast (the engine's own bound on X, `MAX_X`, is far above it). */
const MOST_RESTRICTED_X = 60;

/**
 * Whether a `cantCastThis` ability of the face `spell` is, or CR 205.4e (a legendary instant or sorcery with no legend to its caster), stops `seat` from casting it now. `spell` is the card as it would be on the
 * stack (`castAs`); its own abilities are read, as the engine does for a card anywhere but on the battlefield.
 */
export function castForbiddenByOwnAbility(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
): boolean {
  const card = printedCard(spell);
  const face =
    card === null ? undefined : (printedFaceOf(definitionOf(state, card), spell) ?? undefined);
  if (face === undefined) return false;
  if (legendarySpellWithoutLegend(state, seat, face)) return true;
  return face.abilities.some(
    (a) =>
      a.kind === 'static' &&
      a.static.kind === 'cantCastThis' &&
      (a.condition === undefined ||
        evaluateCondition(state, a.condition, { controller: seat, source: spell.id })),
  );
}

/**
 * CR 205.4e (Supertypes): a legendary instant or sorcery spell can't be cast unless its caster controls a legendary creature or a legendary planeswalker. `face` is the
 * face about to be cast; what the caster controls is read after the layers (CR 205.4a: a permanent that is legendary by an effect counts).
 */
function legendarySpellWithoutLegend(
  state: GameState,
  seat: SeatId,
  face: { readonly supertypes: readonly string[]; readonly types: readonly string[] },
): boolean {
  if (!face.supertypes.includes('legendary')) return false;
  if (!face.types.includes('instant') && !face.types.includes('sorcery')) return false;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    const d = derive(state, obj);
    if (
      d.supertypes.includes('legendary') &&
      (d.types.includes('creature') || d.types.includes('planeswalker'))
    ) {
      return false;
    }
  }
  return true;
}

/**
 * CR 101.2, 604.1 (D-179): "Your opponents can't cast spells during your turn": whether a permanent on the battlefield, controlled by the active
 * player, has that ability now (and its "as long as" condition holds for it) while `seat`, who is not the active player, would cast a spell.
 * A permanent that lost its abilities has none (`derive`). Every way of casting asks (`canCast`, `canCastDuringResolution`).
 */
export function castForbiddenByOpponentsPermanent(
  state: GameState,
  seat: SeatId,
  spell?: GameObject,
  x = 0,
): boolean {
  // CR 101.2, 611.2a: "You can't cast additional spells this turn": an effect that lasts until end of turn, for every way of casting.
  if (
    castIsLocked(
      state,
      seat,
      spell === undefined ? undefined : derive(state, spell).types,
      spell !== undefined && !castFromOwnHand(state, seat, spell),
    )
  ) {
    return true;
  }
  // CR 101.2, 601.3 (Grafdigger's Cage): no spell is cast from a graveyard or a library, by any way of casting.
  if (spell !== undefined && castFromGraveyardOrLibraryForbidden(state)) {
    const zone = originZone(state, spell);
    if (zone === 'graveyard' || zone === 'library') return true;
  }
  // CR 101.2, 604.1 (D-282): "Your opponents can't cast spells with mana value 3 or less": a spell that a permanent of an opponent of the caster describes.
  if (spell !== undefined && forbiddenBySpellFilter(state, seat, spell, x)) return true;
  // CR 101.2, 604.1 (Deafening Silence): "Each player can't cast more than one noncreature spell each turn".
  if (spell !== undefined && forbiddenByCastLimit(state, seat, spell)) return true;
  const active = state.turn.activeSeat;
  if (seat === active) return false;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== active) continue;
    if (!mayHaveStatic(state, obj, 'opponentsCantCastOnYourTurn')) continue;
    const holds = derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'opponentsCantCastOnYourTurn' &&
        (a.condition === undefined || staticConditionHolds(state, a.condition, obj)),
    );
    if (holds) return true;
  }
  return false;
}
