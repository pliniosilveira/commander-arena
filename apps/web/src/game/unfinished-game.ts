/** The game history's record of a table's saved game that can no longer be resumed (issue 753 step 4). */
import type { HistoryGame } from '@commander-arena/cards';
import { historyGameOf } from './game-history';
import { gameRecordOf } from './game-record';
import type { SavedTableGame } from './table-save';

/**
 * The record of a saved game that can no longer be resumed (its table ended while the host's page was away), for the game history
 * like any finished game's: every action applied, with no result. Null when a deck's origin is not known.
 */
export function unfinishedGameOf(saved: SavedTableGame): HistoryGame | null {
  const actions = saved.entries.flatMap((e) =>
    e.kind === 'action' ? [{ seat: e.seat, action: e.action }] : [],
  );
  const record = gameRecordOf(saved.options, saved.options.opponents ?? [], actions);
  if (record === null) return null;
  const { build, engine, parser } = saved.table.versions;
  return historyGameOf(
    record,
    { commit: build, date: '', engine, parser },
    { kind: 'unfinished' },
    saved.progress.turn,
  );
}
