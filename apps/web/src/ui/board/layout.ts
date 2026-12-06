/**
 * Row and hand sizing (A19). The CSS draws what these numbers say; they are pure so the grouping
 * and the hand's overlap are unit tested.
 */
import type { ObjectView } from '@commander-arena/engine';
import { groupEqual, type TileEntry } from './group';

/** The size of every tile of a row: a row never shrinks its cards (it wraps, and the mat grows). */
export interface RowSpec {
  readonly tileH: number;
  readonly tileW: number;
}

export interface RowLayout {
  readonly entries: readonly TileEntry[];
  /** Equal permanents were collapsed into at least one group. */
  readonly grouped: boolean;
}

/**
 * Decides one row: three or more equal permanents stand as one group (issue 368: a group keeps the
 * other cards readable); two stay apart, as the row never runs out of room. `extraKey` keeps apart
 * what the player acts on (`groupEqual`).
 */
export function layoutRow(
  objects: readonly ObjectView[],
  extraKey?: (o: ObjectView) => string,
): RowLayout {
  const entries = groupEqual(objects, extraKey, 3);
  return { entries, grouped: entries.length < objects.length };
}

/**
 * Distance between the left edges of neighbouring hand cards. Cards keep their size and overlap
 * more as the hand grows, but never closer than `minStep` so every card keeps a readable edge.
 */
export function handStep(
  count: number,
  cardW: number,
  width: number,
  gap = 6,
  minStep = 26,
): number {
  if (count <= 1) return cardW + gap;
  const room = (width - cardW) / (count - 1);
  return Math.max(minStep, Math.min(cardW + gap, Math.floor(room)));
}
