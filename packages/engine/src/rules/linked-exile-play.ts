/**
 * "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with this creature." (Evendo Brushrazer; CR 607.2a, 601.2a, 305.1, 604.1): the static
 * ability `playFromLinkedExile` of a permanent lets its controller play, as though from their hand, each card in exile that the permanent exiled with its linked ability (`exile.linked`,
 * `GameObject.linkedExile`). A land is played as a land play and a spell is cast at the timing of its type paying its ordinary cost, both checked where the card is played (`rules/legality.ts`).
 * The permission is the permanent's: it is gone when the permanent leaves the battlefield, loses its abilities or the condition stops being true.
 *
 * "During each player's turn, that player may play a land or cast a spell from among cards exiled with this enchantment, and they may spend mana as though it were mana of any color to cast that
 * spell." (Share the Spoils; `turnPlayer`): the holder is the player whose turn it is, whoever controls the permanent, as long as they have not lost the game (CR 800.4a). Each holder plays one card
 * in each turn of theirs, a land or a spell, not one of each (the Scryfall ruling of 2021-07-23): the use is marked in `TurnLog.linkedExileTurnPlays`, and the land drop of the turn still applies
 * (`canPlayLand`). A card played with another permission (an effect that lets the player play it) uses that one, as the player may choose, and leaves this one unused.
 *
 * "You may play lands from among cards exiled with this artifact." and "You may cast spells from among cards exiled with this artifact. You can't cast more than one spell this way each turn."
 * (Hedonist's Trove; `what`, `onceEachTurn`): two permissions of one permanent, the first for the lands among the cards, the second for the spells, of which the controller casts one in a turn
 * (marked in `TurnLog.linkedExileTurnPlays` like the permission of Share the Spoils); a land played does not use the spell up.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { type LinkedExilePlaySource, linkedExilePlaySources } from './derive-statics';
import { matchesFilter } from './select';

/** Whether `source` lists `obj` among the cards it exiled with its linked ability. */
function exiledWith(source: LinkedExilePlaySource, obj: GameObject): boolean {
  return (source.object.linkedExile ?? []).includes(obj.id);
}

/** Whether the permission `source` is for what is played: a land (`asLand`) or a spell (CR 305.1, 601.2a), as its `what` says. */
function coversKind(source: LinkedExilePlaySource, asLand: boolean): boolean {
  return source.what === undefined || (source.what === 'lands') === asLand;
}

/**
 * The permission of a permanent (or an emblem, Tibalt, Cosmic Impostor) `seat` controls that lets them play `obj`, a card in exile, as a land (`asLand`) or a spell, because it exiled the card
 * with its linked ability, with its condition true as it is now; null when none does. One that lets the mana be spent as though of any color is preferred, as the player may choose which
 * permission they use, then one that is not used up (a `onceEachTurn` one that has been used this turn is none).
 */
function ownPermissionSource(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand: boolean,
  /** For a spell: only a permission paid with life (`true`), only one that pays the ordinary cost (`false`); left out, either. */
  life?: boolean,
): LinkedExilePlaySource | null {
  let found: LinkedExilePlaySource | null = null;
  const used = state.turnLog.linkedExileTurnPlays ?? [];
  for (const source of linkedExilePlaySources(state)) {
    if (source.turnPlayer !== undefined) continue;
    // CR 118.9 (Valgavoth): a land is no spell and pays no mana cost either way.
    if (!asLand && life !== undefined && (source.lifeForMana === true) !== life) continue;
    // CR 607.2a, 406.3 (Shared Fate): the holder is the player who exiled the card, whoever controls the permanent.
    if (source.byExiler === true) {
      if (obj.exiledBy !== seat) continue;
    } else if (controllerOf(state, source.object) !== seat) continue;
    if (!exiledWith(source, obj) || !coversKind(source, asLand)) continue;
    // Dawnhand Dissident (CR 108.3, 601.2a): "creature spells from among cards you own exiled with this creature".
    if (source.ownedByYou === true && obj.owner !== seat) continue;
    if (
      source.cast !== undefined &&
      !matchesFilter(
        state,
        obj,
        { ...source.cast, zone: 'exile' },
        { controller: seat, source: source.object.id },
      )
    ) {
      continue;
    }
    // CR 601.2a (Hedonist's Trove): "You can't cast more than one spell this way each turn."
    if (source.onceEachTurn === true && used.includes(source.object.id)) continue;
    if (
      source.condition === undefined ||
      evaluateCondition(state, source.condition, { controller: seat, source: source.object.id })
    ) {
      if (source.anyManaColor === true) return source;
      // A permission that is not used up is preferred, then one that asks for no additional cost (CR 601.2b: the player chooses which permission they use).
      if (
        found === null ||
        (found.onceEachTurn === true && source.onceEachTurn !== true) ||
        (found.removeCounters !== undefined &&
          source.removeCounters === undefined &&
          (source.onceEachTurn !== true || found.onceEachTurn === true))
      ) {
        found = source;
      }
    }
  }
  return found;
}

/** Whether a permission `seat` has lets them play `obj` (see `ownPermissionSource`). */
function ownPermission(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand: boolean,
  life: boolean,
): boolean {
  return ownPermissionSource(state, seat, obj, asLand, life) !== null;
}

/** The permanent with a `turnPlayer` permission that lets `seat` play `obj` now (it is their turn, they are in the game and have not used the permission this turn), or null. */
function turnPlayerSource(state: GameState, seat: SeatId, obj: GameObject): ObjectId | null {
  if (obj.zone !== 'exile' || state.turn.activeSeat !== seat || getSeat(state, seat).hasLost) {
    return null;
  }
  const used = state.turnLog.linkedExileTurnPlays ?? [];
  for (const source of linkedExilePlaySources(state)) {
    if (source.turnPlayer === undefined || used.includes(source.object.id)) continue;
    if (exiledWith(source, obj)) return source.object.id;
  }
  return null;
}

/** Whether a permanent with a linked-exile permission lets `seat` play `obj`, a card in exile (see the head of the file). */
export function linkedExilePlayPermitted(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand = false,
  /** A spell cast by paying life equal to its mana value, the alternative cost `lifeForMana` (CR 118.9). */
  life = false,
): boolean {
  if (obj.zone !== 'exile') return false;
  return (
    ownPermission(state, seat, obj, asLand, life) ||
    (!life && turnPlayerSource(state, seat, obj) !== null)
  );
}

/**
 * The permanent whose once-a-turn permission `seat` uses to play `obj` (the card they play as a land, `asLand`, or cast now): the `turnPlayer` permission of Share the Spoils, or the
 * `onceEachTurn` one of Hedonist's Trove; null when the card is played with another permission, which is used first (a permission that is not used up, an effect's permission), or with
 * none of this kind.
 */
export function linkedExileTurnUse(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand = false,
): LinkedExilePlaySource | null {
  if (obj.zone !== 'exile') return null;
  const own = ownPermissionSource(state, seat, obj, asLand);
  if (own !== null && own.onceEachTurn !== true) return null;
  if (
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'playPermission' && e.change.seat === seat && e.objects.includes(obj.id),
    )
  ) {
    return null;
  }
  if (own !== null) return own;
  const id = turnPlayerSource(state, seat, obj);
  return id === null
    ? null
    : (linkedExilePlaySources(state).find((s) => s.object.id === id) ?? null);
}

/** Whether the spell cast from exile as `obj` is cast with a `turnPlayer` permission that lets its mana be spent as though it were mana of any color (CR 609.4b). */
export function linkedExileAnyColor(state: GameState, seat: SeatId, obj: GameObject): boolean {
  // Tibalt, Cosmic Impostor (CR 609.4b): the emblem's own permission carries the rider as well.
  if (obj.zone === 'exile' && ownPermissionSource(state, seat, obj, false)?.anyManaColor === true) {
    return true;
  }
  return linkedExileTurnUse(state, seat, obj)?.turnPlayer?.anyManaColor === true;
}

/** `state` with the permission of the permanent `source` used for this turn. */
export function markLinkedExileTurnUse(state: GameState, source: ObjectId): GameState {
  return {
    ...state,
    turnLog: {
      ...state.turnLog,
      linkedExileTurnPlays: [...(state.turnLog.linkedExileTurnPlays ?? []), source],
    },
  };
}

/**
 * Dawnhand Dissident (CR 601.2b, 118.8, 122.1): the counters `seat` removes as an additional cost to cast `obj`, a card in exile, with the linked-exile permission that asks for them; null when
 * the card is cast with another permission (one that asks for nothing, an effect's permission, the permission of the player whose turn it is) or with none of this kind.
 */
export function linkedExileCounterCost(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): { readonly count: number; readonly among: ObjectFilter } | null {
  if (obj.zone !== 'exile') return null;
  if (
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'playPermission' && e.change.seat === seat && e.objects.includes(obj.id),
    )
  ) {
    return null;
  }
  return ownPermissionSource(state, seat, obj, false)?.removeCounters ?? null;
}
