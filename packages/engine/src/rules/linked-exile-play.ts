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
 */
import type { ObjectId, SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { type LinkedExilePlaySource, linkedExilePlaySources } from './derive-statics';

/** Whether `source` lists `obj` among the cards it exiled with its linked ability. */
function exiledWith(source: LinkedExilePlaySource, obj: GameObject): boolean {
  return (source.object.linkedExile ?? []).includes(obj.id);
}

/**
 * The permission of a permanent (or an emblem, Tibalt, Cosmic Impostor) `seat` controls that lets them play `obj`, a card in exile, because it exiled the card with its linked ability, with its
 * condition true as it is now; null when none does. One that lets the mana be spent as though of any color is preferred, as the player may choose which permission they use.
 */
function ownPermissionSource(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): LinkedExilePlaySource | null {
  let found: LinkedExilePlaySource | null = null;
  for (const source of linkedExilePlaySources(state)) {
    if (source.turnPlayer !== undefined) continue;
    if (controllerOf(state, source.object) !== seat) continue;
    if (!exiledWith(source, obj)) continue;
    if (
      source.condition === undefined ||
      evaluateCondition(state, source.condition, { controller: seat, source: source.object.id })
    ) {
      if (source.anyManaColor === true) return source;
      found ??= source;
    }
  }
  return found;
}

/** Whether a permission `seat` has lets them play `obj` (see `ownPermissionSource`). */
function ownPermission(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return ownPermissionSource(state, seat, obj) !== null;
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
export function linkedExilePlayPermitted(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'exile') return false;
  return ownPermission(state, seat, obj) || turnPlayerSource(state, seat, obj) !== null;
}

/**
 * The permanent whose once-a-turn `turnPlayer` permission `seat` uses to play `obj` (the card they play or cast now), or null when the card is played with another permission, which is used
 * first (a permission that is not used up, an effect's permission), or with none of this kind.
 */
export function linkedExileTurnUse(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): LinkedExilePlaySource | null {
  if (obj.zone !== 'exile') return null;
  if (ownPermission(state, seat, obj)) return null;
  if (
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'playPermission' && e.change.seat === seat && e.objects.includes(obj.id),
    )
  ) {
    return null;
  }
  const id = turnPlayerSource(state, seat, obj);
  return id === null
    ? null
    : (linkedExilePlaySources(state).find((s) => s.object.id === id) ?? null);
}

/** Whether the spell cast from exile as `obj` is cast with a `turnPlayer` permission that lets its mana be spent as though it were mana of any color (CR 609.4b). */
export function linkedExileAnyColor(state: GameState, seat: SeatId, obj: GameObject): boolean {
  // Tibalt, Cosmic Impostor (CR 609.4b): the emblem's own permission carries the rider as well.
  if (obj.zone === 'exile' && ownPermissionSource(state, seat, obj)?.anyManaColor === true) {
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
