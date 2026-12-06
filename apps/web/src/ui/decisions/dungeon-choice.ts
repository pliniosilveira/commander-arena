/**
 * The pure parts of the two dungeon questions (issue 744): the room to move the venture marker into (CR 701.49b, 309.5a) and the
 * dungeon to venture into (CR 701.49a). Each answer is the name the dungeon card prints, so the rows say what the card says under
 * that name: the room's ability, or the rooms of the dungeon.
 */
import type { ChooseOptionDecision, DungeonId, GameView } from '@commander-arena/engine';
import { DUNGEONS } from '@commander-arena/engine';

/** One answer of a dungeon question: the name to send back, what the button says, and the words under it. */
export interface DungeonChoiceRow {
  readonly option: string;
  readonly label: string;
  /** The room ability of a room, or the names of a dungeon's rooms. */
  readonly detail: string;
  /** The dungeon card the answer is, or is a room of. */
  readonly dungeon: DungeonId | null;
}

const DUNGEON_IDS = Object.keys(DUNGEONS) as DungeonId[];

/** True for the two questions that ask about a dungeon. */
export function isDungeonChoice(d: Pick<ChooseOptionDecision, 'purpose'>): boolean {
  return d.purpose === 'dungeonRoom' || d.purpose === 'dungeon';
}

/** The dungeon the player's venture marker is in, when a room is asked for. */
export function dungeonOfQuestion(
  view: GameView,
  d: Pick<ChooseOptionDecision, 'seat'>,
): DungeonId | null {
  return view.seats.find((s) => s.id === (d.seat ?? view.viewer))?.dungeon?.dungeon ?? null;
}

/**
 * The rows of the question, in the engine's order. A room: its name and the words of its room ability (CR 309.4c). A dungeon: its name
 * and the names of its rooms from the topmost down. An option no dungeon knows is shown by its name alone.
 */
export function dungeonChoiceRows(
  d: Pick<ChooseOptionDecision, 'purpose' | 'options' | 'seat'>,
  view: GameView,
): readonly DungeonChoiceRow[] {
  if (d.purpose === 'dungeonRoom') {
    const id = dungeonOfQuestion(view, d);
    const rooms = id === null ? null : DUNGEONS[id].rooms;
    return d.options.map((option) => {
      const room = rooms === null ? undefined : Object.values(rooms).find((r) => r.name === option);
      return { option, label: option, detail: room?.text ?? '', dungeon: id };
    });
  }
  return d.options.map((option) => {
    const id = DUNGEON_IDS.find((x) => DUNGEONS[x].name === option) ?? null;
    const names = id === null ? [] : Object.values(DUNGEONS[id].rooms).map((r) => r.name);
    return {
      option,
      label: option,
      detail: names.length === 0 ? '' : `Rooms: ${names.join(', ')}.`,
      dungeon: id,
    };
  });
}

/** The line that says where the venture marker is now, for a room question: "Your venture marker is on Forge." */
export function markerLine(view: GameView, d: Pick<ChooseOptionDecision, 'seat'>): string | null {
  const here = view.seats.find((s) => s.id === (d.seat ?? view.viewer))?.dungeon;
  return here === undefined ? null : `Your venture marker is on ${here.roomName}.`;
}
