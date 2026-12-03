/**
 * The shape of a dungeon card (CR 309.4): its rooms, each with its room ability (CR 309.4c) and the rooms its arrows lead to. Shared by `dungeon-data.ts` and
 * `dungeon-data-afr.ts`.
 */
import type { DungeonRoom, Effect, TargetSpec } from '../ast/types';

export interface RoomData<R extends string = DungeonRoom> {
  /** The name printed on the dungeon card (CR 309.4b: flavor text). */
  readonly name: string;
  /** The effect of the room ability, as the card words it (without the "When you move your venture marker into this room" the rules add, CR 309.4c). */
  readonly text: string;
  /** The rooms an arrow leads to, in the order of the card (empty for the bottommost room). */
  readonly exits: readonly R[];
  readonly effect: Effect;
  readonly targets?: readonly TargetSpec[];
}

export interface DungeonData<R extends string = DungeonRoom> {
  /** The name of the dungeon card. */
  readonly name: string;
  /** The topmost room: where a venture marker is put as the dungeon enters (CR 309.4a). */
  readonly top: R;
  readonly rooms: Readonly<Record<R, RoomData<R>>>;
}
