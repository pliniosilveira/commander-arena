// The command of tools/ai/report.ts (issue 627): reads an issue description from a file, decodes its replay block, replays the game
// to the reported decision and prints the position as Markdown (or JSON with --json). Exit 0 when it replays, 1 when it does not
// (the reason is printed), 2 on bad arguments. A "Report issue" description carries the whole game with no reported decision: the
// tool prints its game log. Cards a report only names are looked up on Scryfall (report-cards.ts).

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { AiReport, GameReport } from '@commander-arena/cards';
import { type CardLookup, scryfallLookup } from './report-cards.ts';
import { actionLine, positionMarkdown, positionOf } from './report-position.ts';
import {
  gameOfBody,
  replayGame,
  replayReport,
  reportOfBody,
  versionWarnings,
} from './report-replay.ts';

export interface Io {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

export const USAGE = 'usage: node tools/ai/report.ts --body <issue description file> [--json]';

/** What the tool says about one description: the printed text and the exit code. */
export async function reportText(
  body: string,
  json: boolean,
  lookup: CardLookup = scryfallLookup,
): Promise<{ text: string; code: number }> {
  let report: AiReport;
  try {
    const game = gameOfBody(body);
    if (game !== null) return await gameText(game, json, lookup);
    report = reportOfBody(body);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return failure(reason, [], json);
  }
  const warnings = versionWarnings(report);
  const replay = await replayReport(report, lookup);
  if (!replay.ok) return failure(replay.reason, warnings, json);
  const position = positionOf(report, replay.position, replay.steps);
  if (json) {
    const meta = {
      format: report.format,
      engine: report.engine,
      parser: report.parser,
      app: report.app,
      seed: report.seed,
      seats: report.seats,
      ai: report.ai,
      aiSeat: report.aiSeat,
    };
    return { text: JSON.stringify({ replays: true, warnings, ...meta, position }), code: 0 };
  }
  return { text: positionMarkdown(report, position, warnings), code: 0 };
}

/** The game log of a whole game: every action that wrote a line, under its turn. */
async function gameText(
  game: GameReport,
  json: boolean,
  lookup: CardLookup,
): Promise<{ text: string; code: number }> {
  const warnings = versionWarnings(game);
  const replay = await replayGame(game, lookup);
  if (!replay.ok) return failure(replay.reason, warnings, json);
  const lines = replay.steps.map((step) => ({
    turn: step.before.turn.number,
    ...actionLine(step),
  }));
  if (json) return { text: JSON.stringify({ replays: true, warnings, log: lines }), code: 0 };
  const out = ['**Replays: yes**', ''];
  for (const w of warnings) out.push(`> ${w}`, '');
  out.push(
    `Engine ${game.engine} · Card parser ${game.parser} · Build ${game.app} · Seed ${game.seed} · ${game.decks.length} seats · AI \`${game.ai}\``,
  );
  let turn = -1;
  for (const line of lines) {
    if (line.text.endsWith('no log line)')) continue;
    if (line.turn !== turn) {
      turn = line.turn;
      out.push('', `### Turn ${turn}`, '');
    }
    out.push(`${line.index}. seat ${line.seat}: ${line.text}`);
  }
  return { text: out.join('\n'), code: 0 };
}

function failure(
  reason: string,
  warnings: readonly string[],
  json: boolean,
): { text: string; code: number } {
  if (json) return { text: JSON.stringify({ replays: false, reason, warnings }), code: 1 };
  const lines = ['**Replays: no**', '', `Reason: ${reason}`];
  for (const w of warnings) lines.push('', `> ${w}`);
  return { text: lines.join('\n'), code: 1 };
}

export async function main(argv: readonly string[], io: Io): Promise<number> {
  let values: { body?: string; json?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { body: { type: 'string' }, json: { type: 'boolean', default: false } },
    }));
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
    return 2;
  }
  if (values.body === undefined) {
    io.err(USAGE);
    return 2;
  }
  let body: string;
  try {
    body = await readFile(path.resolve(values.body), 'utf8');
  } catch (error) {
    io.err(`cannot read ${values.body}: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  const { text, code } = await reportText(body, values.json === true);
  io.out(text);
  return code;
}
