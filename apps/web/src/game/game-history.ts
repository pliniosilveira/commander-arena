/**
 * The player's game history: every finished game, kept compressed on this device only, so that the player can later submit them all
 * at once ("Share my games") as one file attached to a GitHub issue, for `tools/ai/human-compare.ts`. Nothing is sent anywhere by
 * the app. Each game is the replay of the "That was a dumb move" report for the whole game (`GameRecord`), with the build that played
 * it and how it ended (`HistoryGame` of the cards package).
 *
 * The history is capped: at most `HISTORY_MAX_GAMES` games and `HISTORY_MAX_BYTES` compressed bytes, the oldest dropped first. The
 * storage is a small backend interface (IndexedDB in the page, `history-idb.ts`; memory in the tests). Framework-free.
 */
import {
  type GameRecord,
  HISTORY_GAME_FORMAT,
  type HistoryGame,
  type HistoryResult,
  historyFileText,
  historyGameText,
  parseHistoryGame,
} from '@commander-arena/cards';
import type { VersionInfo } from '../version';

export const HISTORY_MAX_GAMES = 200;
export const HISTORY_MAX_BYTES = 10 * 1024 * 1024;

/** One kept game: its key (rising with each game kept, so the lowest is the oldest) and its gzip bytes. */
export interface StoredGame {
  readonly id: number;
  readonly bytes: Uint8Array;
}

/** Where the games are kept. `add` assigns the next id. Every method fails soft (the IndexedDB backend falls back to memory). */
export interface HistoryBackend {
  add(bytes: Uint8Array): Promise<void>;
  all(): Promise<StoredGame[]>;
  delete(ids: readonly number[]): Promise<void>;
  clear(): Promise<void>;
}

export function createMemoryHistoryBackend(): HistoryBackend {
  const games = new Map<number, Uint8Array>();
  let next = 1;
  return {
    async add(bytes) {
      games.set(next, bytes);
      next += 1;
    },
    async all() {
      return [...games.entries()].map(([id, bytes]) => ({ id, bytes }));
    },
    async delete(ids) {
      for (const id of ids) games.delete(id);
    },
    async clear() {
      games.clear();
    },
  };
}

export interface Codec {
  gzip(text: string): Promise<Uint8Array>;
  gunzip(bytes: Uint8Array): Promise<string>;
}

/** gzip with the browser's `CompressionStream` (also in Node 18+, which the unit tests run on). */
export const STREAM_CODEC: Codec = {
  async gzip(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  },
  async gunzip(bytes) {
    const copy = new Uint8Array(bytes);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  },
};

/** The game to keep: the host's record of a finished game, with the build and the end. */
export function historyGameOf(
  record: GameRecord,
  version: VersionInfo,
  result: HistoryResult,
  turns: number,
): HistoryGame {
  return {
    format: HISTORY_GAME_FORMAT,
    engine: version.engine,
    parser: version.parser,
    app: version.commit,
    seats: record.decks.length,
    seed: record.seed,
    freeMulligan: record.freeMulligan,
    ai: record.ai,
    decks: record.decks,
    emblems: record.emblems,
    actions: record.actions,
    result,
    turns,
    // The Claude opponent's section (issue 624): its plays against the shadow HeuristicAgent, and its switches.
    ...(record.claude === undefined ? {} : { claude: record.claude }),
  };
}

export interface HistorySummary {
  readonly games: number;
  readonly bytes: number;
}

export interface HistoryLimits {
  readonly games: number;
  readonly bytes: number;
}

export class GameHistory {
  constructor(
    private readonly backend: HistoryBackend,
    private readonly codec: Codec = STREAM_CODEC,
    private readonly limits: HistoryLimits = {
      games: HISTORY_MAX_GAMES,
      bytes: HISTORY_MAX_BYTES,
    },
  ) {}

  /** Keeps a finished game, then drops the oldest games past the caps (the game just kept stays). */
  async save(game: HistoryGame): Promise<void> {
    if (game.actions.length === 0) return;
    await this.backend.add(await this.codec.gzip(historyGameText(game)));
    const all = (await this.backend.all()).sort((a, b) => a.id - b.id);
    let count = all.length;
    let bytes = all.reduce((sum, g) => sum + g.bytes.length, 0);
    const drop: number[] = [];
    for (const old of all) {
      if (count <= 1 || (count <= this.limits.games && bytes <= this.limits.bytes)) break;
      drop.push(old.id);
      count -= 1;
      bytes -= old.bytes.length;
    }
    if (drop.length > 0) await this.backend.delete(drop);
  }

  async summary(): Promise<HistorySummary> {
    const all = await this.backend.all();
    return { games: all.length, bytes: all.reduce((sum, g) => sum + g.bytes.length, 0) };
  }

  /** Every kept game, oldest first; a game that no longer decompresses or reads is left out. */
  async games(): Promise<HistoryGame[]> {
    const all = (await this.backend.all()).sort((a, b) => a.id - b.id);
    const games: HistoryGame[] = [];
    for (const stored of all) {
      try {
        games.push(parseHistoryGame(JSON.parse(await this.codec.gunzip(stored.bytes))));
      } catch {
        // A damaged entry is skipped: the others still go into the file.
      }
    }
    return games;
  }

  /** The file "Share my games" downloads: every kept game, gzip-compressed, and how many it holds. */
  async file(): Promise<{ readonly bytes: Uint8Array; readonly games: number }> {
    const games = await this.games();
    return { bytes: await this.codec.gzip(historyFileText(games)), games: games.length };
  }

  clear(): Promise<void> {
    return this.backend.clear();
  }
}
