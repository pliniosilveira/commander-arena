/**
 * Dungeons and venturing (CR 309, 701.49). A player's dungeon is the dungeon card they own in the command zone and the room their venture marker is on
 * (`SeatState.dungeon`); the cards themselves are data (`rules/dungeon-data.ts`), outside the game until a venture brings one in (CR 309.2, 309.2d).
 *
 * - "Venture into the dungeon" and "venture into Undercity" are the `venture` effect, run as the `venture` instruction (`runVenture`). A player in no dungeon puts one into the command
 *   zone and the marker on its topmost room (CR 701.49a, 309.2a, 309.4a): for "the dungeon" a dungeon card they choose among Lost Mine of Phandelver, Dungeon of the Mad Mage and Tomb of
 *   Annihilation, one completed before included (a `chooseOption` decision of purpose `dungeon`); for "Undercity" Undercity (CR 701.49d). A player in a room moves the marker to the next
 *   room of the dungeon they are in, whichever the venture names (CR 701.49b, 701.49d), choosing which when two arrows leave it (CR 309.5a: a `chooseOption` decision of purpose
 *   `dungeonRoom`). A player on the bottommost room completes the dungeon and enters one again, chosen the same way (CR 701.49c, 309.5b).
 * - Each room has a triggered room ability, "When you move your venture marker into this room, [effect]" (CR 309.4c): `findDungeonTriggers` makes it a pending trigger with no source from
 *   the `ventured` event, controlled by the dungeon's owner (it goes on the stack with its targets chosen as any trigger's, CR 603.3d). "Room abilities of dungeons you own trigger an
 *   additional time" (CR 603.2d, `roomAbilitiesTriggerAgain`) adds one more for each permanent with it the owner controls: the same room ability again; the marker does not move.
 * - CR 704.5t, 309.6, 309.7: a venture marker on the bottommost room whose dungeon is not the source of a room ability that has triggered and not yet left the stack: the dungeon is removed
 *   from the game, and its owner has completed it (`completeDungeons`, run with the state-based actions).
 */

import type { DungeonId, DungeonRoom, RoomAbilityKey } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat, setSeat } from '../state/ops';
import type {
  GameState,
  InherentAbility,
  Instruction,
  PendingTrigger,
  ResolutionContext,
  TriggeredAbility,
} from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import {
  DUNGEONS,
  type RoomData,
  roomAbilityKey,
  roomData,
  roomsOf,
  VENTURE_DUNGEONS,
} from './dungeon-data';
import { mayHaveStatic } from './printed-statics';
import { done, type StepOutcome } from './step-outcome';

type VentureInstruction = Extract<Instruction, { kind: 'venture' }>;

const DUNGEON_IDS = Object.keys(DUNGEONS) as DungeonId[];

/** The room ability of a room as a triggered ability (CR 309.4c); its trigger is a record of the rule, never evaluated (the pending trigger is made from the event). */
function roomAbility(data: RoomData): TriggeredAbility {
  return {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'each' },
    effect: data.effect,
    ...(data.targets === undefined ? {} : { targets: data.targets }),
  };
}

/** The text a room ability shows on the stack (CR 309.4c), or the empty text for a room the dungeon does not have. */
export function roomText(dungeon: DungeonId, room: DungeonRoom): string {
  const data = roomData(dungeon, room);
  if (data === undefined) return '';
  return `${data.name} — When you move your venture marker into this room, ${data.text.charAt(0).toLowerCase()}${data.text.slice(1)}`;
}

/** The room abilities' texts by the key of their inherent ability (`INHERENT_TEXT`). */
export const ROOM_TEXT: Readonly<Record<RoomAbilityKey, string>> = Object.fromEntries(
  DUNGEON_IDS.flatMap((dungeon) =>
    roomsOf(dungeon).map((room) => [roomAbilityKey(dungeon, room), roomText(dungeon, room)]),
  ),
) as Record<RoomAbilityKey, string>;

/** The dungeon and room an inherent ability key names, or null when it is not a room ability. */
export function roomOfInherent(
  inherent: InherentAbility,
): { readonly dungeon: DungeonId; readonly room: DungeonRoom } | null {
  const at = inherent.indexOf(':');
  if (at < 0) return null;
  const dungeon = DUNGEON_IDS.find((d) => d === inherent.slice(0, at));
  if (dungeon === undefined) return null;
  const room = inherent.slice(at + 1) as DungeonRoom;
  return roomData(dungeon, room) === undefined ? null : { dungeon, room };
}

/** `seat` has no dungeon: the dungeon card is removed from the game (CR 309.7); the field is left out rather than set to undefined. */
function withoutDungeon(state: GameState, seat: SeatId): GameState {
  const { dungeon: _removed, ...rest } = getSeat(state, seat);
  // CR 309.7: the dungeon is completed as it is removed from the game; the player remembers how many.
  return setSeat(state, { ...rest, dungeonsCompleted: (rest.dungeonsCompleted ?? 0) + 1 });
}

/** The option of the room question that stands for `room` of `dungeon`: the name the card prints. */
export const roomOption = (dungeon: DungeonId, room: DungeonRoom): string =>
  roomData(dungeon, room)?.name ?? '';

/** The room of `dungeon` the answer of the question names, or null. */
export function roomChosen(dungeon: DungeonId, option: string): DungeonRoom | null {
  return roomsOf(dungeon).find((room) => roomOption(dungeon, room) === option) ?? null;
}

/** The option of the dungeon question that stands for `dungeon`: the name of the card. */
export const dungeonOption = (dungeon: DungeonId): string => DUNGEONS[dungeon].name;

/** The dungeon "venture into the dungeon" may enter that the answer of the question names, or null (CR 701.49a). */
export function dungeonChosen(option: string): DungeonId | null {
  return VENTURE_DUNGEONS.find((d) => dungeonOption(d) === option) ?? null;
}

/**
 * The instruction `venture` (CR 701.49): moves the venture marker of `ins.seat`. Asks which room when two arrows leave the one it is on and `chosen` is null, and which dungeon to enter
 * when the venture is into "the dungeon" and `chosenDungeon` is not set.
 */
export function runVenture(
  state: GameState,
  res: ResolutionContext,
  ins: VentureInstruction,
): StepOutcome {
  const seat = getSeat(state, ins.seat);
  if (seat.hasLost) return done(state);
  const here = seat.dungeon;
  const exits = here === undefined ? [] : (roomData(here.dungeon, here.room)?.exits ?? []);
  if (here !== undefined && exits.length > 0) {
    // CR 701.49b, 701.49d, 309.5a: the marker moves on in the dungeon the player is in, whichever dungeon the venture names.
    const [only] = exits;
    let to: DungeonRoom;
    if (exits.length === 1 && only !== undefined) {
      to = only;
    } else if (ins.chosen !== null && exits.includes(ins.chosen)) {
      // The room the player chose among the arrows leaving the one they are in.
      to = ins.chosen;
    } else {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'chooseOption',
          seat: ins.seat,
          purpose: 'dungeonRoom',
          options: exits.map((room) => roomOption(here.dungeon, room)),
          source: res.object,
          sourceName: DUNGEONS[here.dungeon].name,
          sourceOracleText: '',
        },
      };
    }
    const next = patchSeat(state, ins.seat, { dungeon: { dungeon: here.dungeon, room: to } });
    return done(next, [
      { kind: 'ventured', seat: ins.seat, dungeon: here.dungeon, room: to, from: here.room },
    ]);
  }
  // CR 701.49a, 701.49c, 701.49d, 309.2a: a dungeon is put into the command zone: Undercity for "venture into Undercity", the one the player chooses for "venture into the dungeon" (any
  // of them, one completed before included). The choice is part of the venture, made as it resolves; on the bottommost room the card is chosen as the old one leaves (the same
  // cards are open to the choice either way).
  let enter: DungeonId;
  if (ins.dungeon === 'undercity') {
    enter = 'undercity';
  } else if (ins.chosenDungeon !== undefined) {
    enter = ins.chosenDungeon;
  } else {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: ins.seat,
        purpose: 'dungeon',
        options: VENTURE_DUNGEONS.map(dungeonOption),
        source: res.object,
        sourceName: 'Venture into the dungeon',
        sourceOracleText: '',
      },
    };
  }
  let next = state;
  const events: GameEvent[] = [];
  if (here !== undefined) {
    // CR 701.49c, 309.5b: on the bottommost room: the dungeon is removed from the game (completed, CR 309.7), then a dungeon is put into the command zone again.
    next = withoutDungeon(next, ins.seat);
    events.push({ kind: 'dungeonCompleted', seat: ins.seat, dungeon: here.dungeon });
  }
  const top = DUNGEONS[enter].top;
  next = patchSeat(next, ins.seat, { dungeon: { dungeon: enter, room: top } });
  events.push({ kind: 'ventured', seat: ins.seat, dungeon: enter, room: top, from: null });
  return done(next, events);
}

/** How many permanents `seat` controls with "Room abilities of dungeons you own trigger an additional time" (CR 603.2d): each makes a room ability trigger once more. */
function extraRoomTriggers(state: GameState, seat: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (!mayHaveStatic(state, obj, 'roomAbilitiesTriggerAgain')) continue;
    extra += derive(state, obj).abilities.filter(
      (a) => a.kind === 'static' && a.static.kind === 'roomAbilitiesTriggerAgain',
    ).length;
  }
  return extra;
}

/**
 * CR 309.4c: the room abilities that the `ventured` events trigger, each controlled by the player who moved their venture marker (the dungeon's owner). CR 603.2d: with
 * `roomAbilitiesTriggerAgain` on permanents that player controls, the room ability triggers that many more times.
 */
export function findDungeonTriggers(
  state: GameState,
  events: readonly GameEvent[],
): PendingTrigger[] {
  const found: PendingTrigger[] = [];
  for (const e of events) {
    if (e.kind !== 'ventured') continue;
    const data = roomData(e.dungeon, e.room);
    if (data === undefined) continue;
    const trigger: PendingTrigger = {
      source: null,
      inherent: roomAbilityKey(e.dungeon, e.room),
      controller: e.seat,
      abilityIndex: -1,
      ability: roomAbility(data),
      subject: null,
    };
    const times = 1 + extraRoomTriggers(state, e.seat);
    for (let n = 0; n < times; n += 1) found.push(trigger);
  }
  return found;
}

/** Whether a room ability of `seat`'s dungeon has triggered and not yet left the stack (CR 704.5t): waiting to go on the stack, being put there, or on it. */
function hasRoomAbilityPending(state: GameState, seat: SeatId): boolean {
  const isRoom = (inherent: InherentAbility | undefined): boolean =>
    inherent !== undefined && roomOfInherent(inherent) !== null;
  return (
    state.pendingTriggers.some((t) => t.controller === seat && isRoom(t.inherent)) ||
    (state.triggering?.queue ?? []).some((t) => t.controller === seat && isRoom(t.inherent)) ||
    state.stack.some((id) => {
      const obj = state.objects[id];
      return obj?.controller === seat && isRoom(obj.stack?.inherent);
    })
  );
}

/**
 * CR 704.5t, 309.6, 309.7: every player whose venture marker is on the bottommost room of their dungeon, and whose dungeon is the source of no room ability that is waiting or on the
 * stack, has the dungeon removed from the game: they complete it. Returns null when no player does.
 */
export function completeDungeons(
  state: GameState,
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  let next = state;
  const events: GameEvent[] = [];
  for (const seat of state.seats) {
    const here = seat.dungeon;
    if (here === undefined) continue;
    if ((roomData(here.dungeon, here.room)?.exits.length ?? 0) > 0) continue;
    if (hasRoomAbilityPending(state, seat.id)) continue;
    next = withoutDungeon(next, seat.id);
    events.push({ kind: 'dungeonCompleted', seat: seat.id, dungeon: here.dungeon });
  }
  return events.length === 0 ? null : { state: next, events };
}
