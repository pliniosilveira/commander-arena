/**
 * The game history: every finished game the web app kept on the player's device, in a file the player can attach to a GitHub issue
 * ("Share my games"), so that `tools/ai/human-compare.ts` replays the human's decisions and asks the AI what it would have done at
 * each. One game is the replay of an AI report (`ai-report.ts`: seed, settings, decks, every action) for the whole game, with the
 * build that played it and how it ended; seat 0 is always the human.
 *
 * The web app writes one compressed game at a time into IndexedDB (`apps/web/src/game/game-history.ts`) and, on submit, the whole
 * history as one gzip file; the tool reads it back with Node's zlib. This module is the format both read.
 */
import { z } from 'zod';
import {
  emblemSchema,
  type GameRecord,
  replayDeckSchema,
  seatSchema,
  stepSchema,
} from './ai-report';
import { claudeRecordSchema } from './claude-record';

/** The version of one game's format; a reader refuses any other. */
export const HISTORY_GAME_FORMAT = 1;

/** What the file says it is, so that a wrong file is refused with a clear reason. */
export const HISTORY_FILE_KIND = 'commander-arena-games';

/** The name the downloaded file gets. */
export const HISTORY_FILE_NAME = 'commander-arena-games.json.gz';

/** The seat the human played in every kept game. */
export const HISTORY_HUMAN_SEAT = 0;

/**
 * How a kept game ended: a winner, a draw, or no result (`unfinished`: a game of a multiplayer table whose host's page was away
 * until the table ended, issue 753 step 4).
 */
export type HistoryResult =
  | { readonly kind: 'win'; readonly winner: number }
  | { readonly kind: 'draw' }
  | { readonly kind: 'unfinished' };

export interface HistoryGame extends GameRecord {
  readonly format: typeof HISTORY_GAME_FORMAT;
  /** `ENGINE_VERSION` and `PARSER_VERSION` of the build that played the game. */
  readonly engine: number;
  readonly parser: number;
  /** The build's short commit (`dev` outside a real build): where to replay a game this tree no longer replays. */
  readonly app: string;
  readonly seats: number;
  readonly result: HistoryResult;
  /** The turn the game ended on. */
  readonly turns: number;
}

export interface HistoryFile {
  readonly kind: typeof HISTORY_FILE_KIND;
  readonly games: readonly HistoryGame[];
}

const resultSchema = z.union([
  z.strictObject({ kind: z.literal('win'), winner: seatSchema }),
  z.strictObject({ kind: z.literal('draw') }),
  z.strictObject({ kind: z.literal('unfinished') }),
]);

const gameSchema = z.strictObject({
  format: z.literal(HISTORY_GAME_FORMAT),
  engine: z.number().int().min(0),
  parser: z.number().int().min(0),
  app: z.string(),
  seed: z.number().int(),
  seats: z.number().int().min(2).max(4),
  freeMulligan: z.boolean(),
  ai: z.enum(['casual', 'normal', 'claude']),
  claude: claudeRecordSchema.optional(),
  decks: z.array(replayDeckSchema),
  emblems: z.array(emblemSchema),
  actions: z.array(stepSchema).min(1),
  result: resultSchema,
  turns: z.number().int().min(0),
});

/** The text of one game as the web app stores it (compressed): the game as JSON. */
export function historyGameText(game: HistoryGame): string {
  return JSON.stringify(game);
}

/** The text of the whole file (before compression). */
export function historyFileText(games: readonly HistoryGame[]): string {
  const file: HistoryFile = { kind: HISTORY_FILE_KIND, games };
  return JSON.stringify(file);
}

function whereOf(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue === undefined ? '' : ` at ${issue.path.join('.') || 'top level'}: ${issue.message}`;
}

/** One game of the file, checked; throws, saying what is wrong, when it is not a game of this format. */
export function parseHistoryGame(raw: unknown): HistoryGame {
  const format = (raw as { format?: unknown } | null)?.format;
  if (format !== HISTORY_GAME_FORMAT) {
    throw new Error(
      `the game is format ${String(format)}; this tree reads format ${HISTORY_GAME_FORMAT}`,
    );
  }
  const parsed = gameSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`the game is not well formed${whereOf(parsed.error)}`);
  const game = parsed.data as unknown as HistoryGame;
  if (game.decks.length !== game.seats) {
    throw new Error(`the game names ${game.seats} seats but carries ${game.decks.length} decks`);
  }
  return game;
}

export type ParsedHistoryGame =
  | { readonly ok: true; readonly game: HistoryGame }
  | { readonly ok: false; readonly index: number; readonly reason: string };

/**
 * The games of a decompressed file, each checked on its own: one damaged game does not hide the others. Throws when the text is not a
 * history file at all.
 */
export function parseHistoryFileText(text: string): ParsedHistoryGame[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('the file is not JSON');
  }
  const head = raw as { kind?: unknown; games?: unknown } | null;
  if (head?.kind !== HISTORY_FILE_KIND || !Array.isArray(head.games)) {
    throw new Error(`the file is not a "${HISTORY_FILE_KIND}" file`);
  }
  return head.games.map((entry: unknown, index: number): ParsedHistoryGame => {
    try {
      return { ok: true, game: parseHistoryGame(entry) };
    } catch (error) {
      return { ok: false, index, reason: error instanceof Error ? error.message : String(error) };
    }
  });
}
