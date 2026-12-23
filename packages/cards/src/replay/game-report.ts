/**
 * The game a "Report issue" issue carries: the replay of an AI report (`ai-report.ts`) for the whole game so far, with no reported
 * decision. The web app writes it (`apps/web/src/import/bug-report.ts`); `tools/ai/report.ts` replays it and prints the game log.
 */
import { z } from 'zod';
import { fencedPayload, fencedPayloadBlock } from '../corpus/issue-block';
import {
  AI_REPORT_ENCODING,
  emblemSchema,
  type GameRecord,
  lightDeck,
  replayDeckSchema,
  stepSchema,
} from './ai-report';

/** The version of the format; a reader refuses any other. */
export const GAME_REPORT_FORMAT = 1;

/** The words that open the block; the reader finds the block by them. */
export const GAME_REPORT_SUMMARY = 'Game data of this report';

export interface GameReport extends Omit<GameRecord, 'claude'> {
  readonly format: typeof GAME_REPORT_FORMAT;
  /** `ENGINE_VERSION` and `PARSER_VERSION` of the build that played the game, and its short commit. */
  readonly engine: number;
  readonly parser: number;
  readonly app: string;
}

const report = z.strictObject({
  format: z.literal(GAME_REPORT_FORMAT),
  engine: z.number().int().min(0),
  parser: z.number().int().min(0),
  app: z.string(),
  seed: z.number().int(),
  freeMulligan: z.boolean(),
  ai: z.enum(['casual', 'normal', 'claude']),
  decks: z.array(replayDeckSchema).min(2).max(4),
  emblems: z.array(emblemSchema),
  actions: z.array(stepSchema),
});

/** The text that is compressed: the game as JSON, its decks by name only. */
export function gameReportText(
  record: GameRecord,
  build: { readonly engine: number; readonly parser: number; readonly commit: string },
): string {
  const out: GameReport = {
    format: GAME_REPORT_FORMAT,
    engine: build.engine,
    parser: build.parser,
    app: build.commit,
    seed: record.seed,
    freeMulligan: record.freeMulligan,
    ai: record.ai,
    decks: record.decks.map(lightDeck),
    emblems: record.emblems,
    actions: record.actions,
  };
  return JSON.stringify(out);
}

/** The game of a decompressed text. Throws, saying what is wrong, when it is not a game of this format. */
export function parseGameReportText(text: string): GameReport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('the game data is not JSON');
  }
  const parsed = report.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue === undefined ? '' : ` at ${issue.path.join('.')}: ${issue.message}`;
    throw new Error(`the game data is not a well-formed record${where}`);
  }
  return parsed.data as unknown as GameReport;
}

/** The block around an encoded payload, as the issue's description shows it (collapsed). */
export function gameReportBlock(payload: string, actions: number): string {
  return fencedPayloadBlock(
    `${GAME_REPORT_SUMMARY} (format ${GAME_REPORT_FORMAT}, ${actions} actions, ${AI_REPORT_ENCODING})`,
    payload,
  );
}

/** The payload of the block in an issue's description, or null when it has none. Throws when the block is damaged. */
export function gameReportPayload(description: string): string | null {
  return fencedPayload(description, GAME_REPORT_SUMMARY, 'game data');
}
