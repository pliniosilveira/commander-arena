/**
 * The static abilities that protect a player, read from the abilities of the permanents on the battlefield (CR 113.6, 604.1, 613.1f: a
 * permanent that lost its abilities protects nobody; D-149):
 * - `playerHexproof` ("You have hexproof", CR 702.11b): opponents' spells and abilities can't target the player;
 * - `playerShroud` ("You have shroud", CR 702.18b): no spell or ability can target the player, their own included;
 * - `cantLoseGame` ("You can't lose the game", CR 104.3): the state-based actions that make a player lose do not (`rules/sba.ts`).
 * - `opponentsCantWin` ("Your opponents can't win the game", CR 104.2b): an effect that makes a player win does nothing (`cannotWinGame`); CR 104.2a, a player whose opponents have all left, overrides it.
 * - `cantWinGame` and `opponentsCantLose` ("You can't win the game and your opponents can't lose the game", CR 104.2b, 104.3): the mirror image, read by `cannotWinGame` and `cannotLoseGame`.
 * - `playerProtection` ("You have protection from the chosen card type", CR 702.16, D-376): spells and abilities from a source of the type can't target
 *   the player (CR 702.16b) and damage from such a source to the player is prevented (CR 702.16e).
 * - `damageNoLifeLoss` ("Damage doesn't cause you to lose life", CR 120.3a): damage to the controller loses them no life (`rules/damage.ts`).
 * - `cantGainLife` ("Your opponents can't gain life", CR 119.7, D-363): the opponents of the controller gain no life (`rules/life-gain.ts`).
 */

import type { StaticEffect } from '../ast/types';
import type { CardType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { hasCantLose } from './player-cant-lose';
import { mayHaveStatic } from './printed-statics';
import { sourceBelongsTo, sourceColors, sourceTypes } from './protection';
import { staticConditionHolds } from './static-conditions';

/** Whether the player has a permanent on the battlefield with a static ability of the kind. */
function hasStaticOf(state: GameState, seat: SeatId, kind: StaticEffect['kind']): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, kind)) continue;
    if (derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind)) {
      return true;
    }
  }
  return false;
}

/**
 * The card types the player `seat` has protection from (CR 702.16, D-376): the `playerProtection` static abilities of the permanents they control, read
 * after the layers. "The chosen card type" is the type the permanent with the ability chose as it entered; it chose none: the ability protects from nothing.
 */
export function playerProtectedTypes(state: GameState, seat: SeatId): readonly CardType[] {
  const types: CardType[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, 'playerProtection')) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'playerProtection') continue;
      if (a.static.from === 'cardType') types.push(...a.static.types);
      else if (obj.chosen?.cardType !== undefined) types.push(obj.chosen.cardType);
    }
  }
  return types;
}

/**
 * CR 702.16a, 702.16b, 702.16e (D-376): whether the player `seat` has protection from a card type the source has, so that a spell or ability from the
 * source can't target them and damage it would deal to them is prevented. The source is read as it is, or as it last was (`sourceTypes`).
 */
export function playerHasProtectionFrom(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
): boolean {
  if (
    state.continuousEffects.some(
      (effect) =>
        effect.change.kind === 'playerProtectionEverything' &&
        (effect.players ?? []).includes(seat),
    )
  ) {
    return true;
  }
  // CR 702.16k (Guardian Archon): protection from a player stops every object that player controls.
  if (
    state.continuousEffects.some(
      (effect) =>
        effect.change.kind === 'playerProtectionFromPlayer' &&
        (effect.players ?? []).includes(seat) &&
        sourceBelongsTo(state, source, effect.change.from),
    )
  ) {
    return true;
  }
  // CR 702.16a (Seht's Tiger): protection from a color stops a source that has it.
  const colors = state.continuousEffects.flatMap((effect) =>
    effect.change.kind === 'playerProtectionFromColor' && (effect.players ?? []).includes(seat)
      ? [effect.change.color]
      : [],
  );
  if (colors.length > 0 && sourceColors(state, source).some((c) => colors.includes(c))) return true;
  const mine = playerProtectedTypes(state, seat);
  if (mine.length === 0) return false;
  return sourceTypes(state, source).some((t) => mine.includes(t));
}

/**
 * Whether a continuous effect of this turn gives the player hexproof against `source` (CR 702.11b; `grantPlayerHexproof`, Hylda group 3, `rules/player-hexproof.ts`). Hexproof from
 * colors (Veil of Summer, CR 702.11d) stops only a source of one of those colors: a spell of that color, or an ability of a source of that color.
 */
function hasGrantedHexproof(state: GameState, seat: SeatId, source: ObjectId | null): boolean {
  return state.continuousEffects.some((e) => {
    if (e.change.kind !== 'playerHexproof' || !(e.players ?? []).includes(seat)) return false;
    const from = e.change.from;
    return from === undefined || sourceColors(state, source).some((c) => from.includes(c));
  });
}

/**
 * CR 702.11b: whether a spell or ability controlled by `by` may target the player `seat`. `source` is the spell or ability's source: the player's
 * protection from a card type (CR 702.16b, D-376) stops a source of that type, even one the player controls.
 */
export function playerCanBeTargetedBy(
  state: GameState,
  seat: SeatId,
  by: SeatId,
  source: ObjectId | null = null,
): boolean {
  if (playerHasProtectionFrom(state, seat, source)) return false;
  // CR 702.18a, 702.18b (Solitary Confinement): "You have shroud": no spell or ability can target the player, whoever controls it.
  if (hasStaticOf(state, seat, 'playerShroud')) return false;
  // CR 702.11b (Hylda group 3): "You gain hexproof until end of turn" gives the same protection for the rest of the turn.
  return (
    seat === by ||
    !(hasStaticOf(state, seat, 'playerHexproof') || hasGrantedHexproof(state, seat, source))
  );
}

/** Whether a permanent controlled by an opponent of `seat` (anyone else: there are no teams) has a static ability of the kind. */
function opponentHasStaticOf(state: GameState, seat: SeatId, kind: StaticEffect['kind']): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) === seat) continue;
    if (!mayHaveStatic(state, obj, kind)) continue;
    if (derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind)) {
      return true;
    }
  }
  return false;
}

/**
 * CR 104.3, 101.2: whether the state-based actions and effects leave the player in the game whatever their life total and counters: their own `cantLoseGame`, or
 * an opponent's `opponentsCantLose` ("Your opponents can't lose the game").
 */
export function cannotLoseGame(state: GameState, seat: SeatId): boolean {
  return (
    hasCantLose(state, seat, 'game') ||
    hasStaticOf(state, seat, 'cantLoseGame') ||
    opponentHasStaticOf(state, seat, 'opponentsCantLose')
  );
}

/**
 * CR 104.2b, 101.2: whether an effect says the player `seat` can't win the game: a permanent an opponent of `seat` controls has `opponentsCantWin` ("Your opponents can't win the
 * game"), or one of their own has `cantWinGame` ("You can't win the game"). `rules/win-game.ts` reads it, so an effect that says `seat` wins does nothing. The last player in the
 * game still wins by CR 104.2a, which overrides it (`evaluateGameEnd`).
 */
export function cannotWinGame(state: GameState, seat: SeatId): boolean {
  return (
    hasCantLose(state, seat, 'win') ||
    opponentHasStaticOf(state, seat, 'opponentsCantWin') ||
    hasStaticOf(state, seat, 'cantWinGame')
  );
}

/**
 * CR 121.2b, 604.1 (Narset, Parter of Veils): whether `seat` has drawn as many cards this turn as an effect lets them: a permanent an opponent of `seat` controls has `drawLimit` for
 * `opponents` ("Each opponent can't draw more than one card each turn"), or any permanent has it for `players`. The least `max` of the effects that apply is the limit. Every draw
 * goes through `drawCard`, which asks here, so a draw past the limit does not happen.
 */
export function drawLimitReached(state: GameState, seat: SeatId): boolean {
  const drawn = getSeat(state, seat).cardsDrawnThisTurn;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'drawLimit')) continue;
    const controller = controllerOf(state, obj);
    for (const a of derive(state, obj).abilities) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'drawLimit' &&
        (a.static.who === 'players' || controller !== seat) &&
        drawn >= a.static.max
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * CR 120.3a, 604.1 (Archon of Coronation): whether a permanent the player `seat` controls says "damage doesn't cause you to lose life" and its condition ("as long as you're the monarch")
 * holds now. Damage dealt to the player (`rules/damage.ts`) then causes no life loss; every other result of the damage still happens.
 */
export function damageCausesNoLifeLoss(state: GameState, seat: SeatId): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, 'damageNoLifeLoss')) continue;
    if (
      derive(state, obj).abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'damageNoLifeLoss' &&
          (a.condition === undefined || staticConditionHolds(state, a.condition, obj)),
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * CR 119.7, 604.1 (D-363): whether an effect says the player `seat` can't gain life: a permanent an opponent of `seat` controls has `cantGainLife` ("Your
 * opponents can't gain life"), or any permanent has it for `players` ("Players can't gain life"). `rules/life-gain.ts` reads it, so every gain of life the player would make (an effect, lifelink damage, an exchange that
 * raises the life total) does not happen.
 */
export function cannotGainLife(state: GameState, seat: SeatId): boolean {
  // CR 119.7, 611.2a: "Your opponents can't gain life this turn" (`playerCantGainLife`).
  if (
    state.continuousEffects.some(
      (effect) =>
        effect.change.kind === 'playerCantGainLife' && (effect.players ?? []).includes(seat),
    )
  ) {
    return true;
  }
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    const controller = controllerOf(state, obj);
    if (!mayHaveStatic(state, obj, 'cantGainLife')) continue;
    // `players` is every player, the controller too; `opponents` only the opponents of the controller.
    if (
      derive(state, obj).abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'cantGainLife' &&
          (a.static.who === 'players' || controller !== seat),
      )
    ) {
      return true;
    }
  }
  return false;
}
