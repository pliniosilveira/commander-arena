/**
 * The saved game of a multiplayer table (SPEC 4.5, issue 753 step 4): the host's page runs the game, so when it reloads or crashes
 * the game would be lost. The game host (`host.ts`) writes, after every change it makes, what a new host needs to rebuild the game
 * exactly: the options it started with (the seed and every deck), then a journal of what it applied (each action, the lines it
 * wrote itself, a seat the AI took over), the last `seq` of each guest's requests and the snapshot revision. The engine is
 * deterministic, so replaying the journal through the same code gives the same state and the same log; replaying a long game takes
 * about a second, and the journal is small (tens of KiB), where the state itself is hundreds.
 *
 * The page's table (its id, who sits where) is saved with it, so the host's page can open the same table again. Framework-free:
 * the backend is IndexedDB in the browser (`table-save-idb.ts`) and memory in the tests.
 */
import type { Action, SeatId } from '@commander-arena/engine';
import type { LogLevel, NewGameOptions, TableMeta } from './protocol';

export type { SavedGuest, TableMeta } from './protocol';

/** The version of the saved format: a save of another version is not resumed. */
export const TABLE_SAVE_FORMAT = 1;

/** One change the host made to the game, in order: what a resumed host replays. */
export type JournalEntry =
  | { readonly kind: 'action'; readonly seat: SeatId; readonly action: Action }
  /** A log line the host wrote itself (the Claude opponent's notes), not one an event writes. */
  | {
      readonly kind: 'line';
      readonly seat: SeatId;
      readonly text: string;
      readonly level: LogLevel;
    }
  /** The host handed an absent guest's seat to the AI (`resolveAbsent`). */
  | { readonly kind: 'ai-seat'; readonly seat: SeatId };

/** How far the saved game got: written with each batch of entries. */
export interface SaveProgress {
  /** The highest `seq` handled for each guest's seat. */
  readonly lastSeq: Readonly<Record<number, number>>;
  /** The host's snapshot revision when this was written. */
  readonly revision: number;
  /** The game's turn, for the record of a game that cannot be resumed. */
  readonly turn: number;
}

export interface SavedTableGame {
  readonly format: number;
  readonly table: TableMeta;
  /** The options the game started with (without `table`). */
  readonly options: NewGameOptions;
  readonly entries: readonly JournalEntry[];
  readonly progress: SaveProgress;
}

/** Where the game is saved. One game at a time: `begin` replaces any other. Every method fails soft. */
export interface TableSaveStore {
  begin(table: TableMeta, options: NewGameOptions): Promise<void>;
  /** Adds the entries made since the last call, with the progress as it is now, in one write. */
  append(entries: readonly JournalEntry[], progress: SaveProgress): Promise<void>;
  /** The table of the saved game only (cheap: for the menu's offer), or null. */
  loadTable(): Promise<TableMeta | null>;
  load(): Promise<SavedTableGame | null>;
  clear(): Promise<void>;
}

const NO_PROGRESS: SaveProgress = { lastSeq: {}, revision: 0, turn: 0 };

export function createMemoryTableSave(): TableSaveStore {
  let saved: { table: TableMeta; options: NewGameOptions } | null = null;
  let entries: JournalEntry[] = [];
  let progress: SaveProgress = NO_PROGRESS;
  // Structured copies, as IndexedDB keeps them: the caller's objects may change afterwards.
  const copy = <T>(value: T): T => structuredClone(value);
  return {
    async begin(table, options) {
      saved = copy({ table, options });
      entries = [];
      progress = NO_PROGRESS;
    },
    async append(more, now) {
      if (saved === null) return;
      entries.push(...copy(more));
      progress = copy(now);
    },
    async loadTable() {
      return saved === null ? null : copy(saved.table);
    },
    async load() {
      if (saved === null) return null;
      return copy({
        format: TABLE_SAVE_FORMAT,
        table: saved.table,
        options: saved.options,
        entries,
        progress,
      });
    },
    async clear() {
      saved = null;
      entries = [];
      progress = NO_PROGRESS;
    },
  };
}
