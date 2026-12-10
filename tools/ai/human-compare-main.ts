// The command of tools/ai/human-compare.ts: reads the file, compares every game this tree replays, and prints the disagreement rate
// overall and by decision kind, then the disagreements (with their play-out verdict under --playout). Exit 0 when at least one game
// was compared, 1 when none was, 2 on bad arguments.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { HISTORY_HUMAN_SEAT, type HistoryGame } from '@commander-arena/cards';
import {
  compareGame,
  type Decision,
  incompatibility,
  messageOf,
  NAMED_KINDS,
  readHistoryFile,
} from './human-compare-core.ts';
import { type Judgement, judge, playOut } from './human-compare-playout.ts';

export interface Io {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

export const USAGE =
  'usage: node tools/ai/human-compare.ts --file <commander-arena-games.json.gz> [--playout <samples>] [--horizon <turns>] [--list <n>]';

export interface Options {
  /** Copies per move in the play-out of each disagreement; 0 plays none. */
  readonly playout: number;
  readonly horizon: number;
  /** How many disagreements to list at most. */
  readonly list: number;
}

interface Listed {
  readonly game: number;
  readonly decision: Decision;
  readonly judgement?: Judgement | 'refused';
}

const pct = (part: number, whole: number) =>
  whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)}%`;

function gameLine(n: number, game: HistoryGame): string {
  const decks = game.decks.map((d) => d.name || d.precon || d.hidden || '?').join(' vs ');
  const end =
    game.result.kind === 'draw'
      ? 'a draw'
      : game.result.kind === 'unfinished'
        ? 'unfinished'
        : game.result.winner === HISTORY_HUMAN_SEAT
          ? 'won by the human'
          : `won by seat ${game.result.winner}`;
  return `Game ${n} (seed ${game.seed}, ${decks}, ${game.turns} ${game.turns === 1 ? 'turn' : 'turns'}, ${end}, build ${game.app})`;
}

/** The whole report of one file's text. */
export async function compareText(
  bytes: Uint8Array,
  options: Options,
  progress: (text: string) => void = () => undefined,
): Promise<{ text: string; code: number }> {
  let parsed: ReturnType<typeof readHistoryFile>;
  try {
    parsed = readHistoryFile(bytes);
  } catch (error) {
    return { text: `The file cannot be read: ${messageOf(error)}`, code: 1 };
  }
  const lines: string[] = [`${parsed.length} games in the file.`, ''];
  const totals = new Map<string, { decisions: number; disagreements: number }>();
  const listed: Listed[] = [];
  let compared = 0;
  for (const [i, entry] of parsed.entries()) {
    const n = i + 1;
    if (!entry.ok) {
      lines.push(`- Game ${n}: skipped, it is damaged: ${entry.reason}`);
      continue;
    }
    const game = entry.game;
    const skip = incompatibility(game);
    if (skip !== null) {
      lines.push(`- ${gameLine(n, game)}: skipped, ${skip}`);
      continue;
    }
    progress(`game ${n}/${parsed.length}: replaying ${game.actions.length} actions`);
    const result = await compareGame(game);
    if (!result.ok) {
      lines.push(`- ${gameLine(n, game)}: does not replay: ${result.reason}`);
      continue;
    }
    compared += 1;
    const disagreements = result.decisions.filter((d) => !d.agree);
    lines.push(
      `- ${gameLine(n, game)}: ${result.decisions.length} decisions, ${disagreements.length} disagreements (${pct(disagreements.length, result.decisions.length)})`,
    );
    for (const d of result.decisions) {
      const t = totals.get(d.kind) ?? { decisions: 0, disagreements: 0 };
      totals.set(d.kind, {
        decisions: t.decisions + 1,
        disagreements: t.disagreements + (d.agree ? 0 : 1),
      });
    }
    for (const d of disagreements) {
      if (listed.length >= options.list) break;
      let judgement: Judgement | 'refused' | undefined;
      if (options.playout > 0 && d.ai !== null) {
        progress(`game ${n}: playing out action ${d.index}`);
        const human = await playOut(
          d.before,
          HISTORY_HUMAN_SEAT,
          d.human,
          options.playout,
          options.horizon,
        );
        const ai = await playOut(
          d.before,
          HISTORY_HUMAN_SEAT,
          d.ai,
          options.playout,
          options.horizon,
        );
        judgement = human === null || ai === null ? 'refused' : judge(human, ai);
      }
      listed.push({ game: n, decision: d, ...(judgement === undefined ? {} : { judgement }) });
    }
  }

  let decisions = 0;
  let disagreements = 0;
  for (const t of totals.values()) {
    decisions += t.decisions;
    disagreements += t.disagreements;
  }
  lines.push(
    '',
    `Compared ${compared} of ${parsed.length} games: ${decisions} human decisions, ${disagreements} where the AI would have done otherwise (${pct(disagreements, decisions)}).`,
    '',
    '| Decision | Decisions | Disagreements | Rate |',
    '| --- | --- | --- | --- |',
  );
  const kinds = [
    ...NAMED_KINDS,
    ...[...totals.keys()].filter((k) => !(NAMED_KINDS as readonly string[]).includes(k)).sort(),
  ];
  for (const kind of kinds) {
    const t = totals.get(kind) ?? { decisions: 0, disagreements: 0 };
    lines.push(
      `| ${kind} | ${t.decisions} | ${t.disagreements} | ${pct(t.disagreements, t.decisions)} |`,
    );
  }
  if (listed.length > 0) {
    lines.push('', disagreementsHeading(listed.length, disagreements, options));
    for (const l of listed) lines.push(listedLine(l));
  }
  return { text: lines.join('\n'), code: compared > 0 ? 0 : 1 };
}

function disagreementsHeading(shown: number, all: number, options: Options): string {
  const which = shown < all ? `The first ${shown} of ${all} disagreements` : 'The disagreements';
  const how =
    options.playout > 0
      ? ` (each move played out on ${options.playout} copies for ${options.horizon} turns: win rate of the human seat, then the mean evaluator gap, human minus AI)`
      : '';
  return `${which}${how}:`;
}

function listedLine(l: Listed): string {
  const d = l.decision;
  const head = `- Game ${l.game}, action ${d.index}, turn ${d.turn} (${d.step}), ${d.kind}: human: ${d.humanText}; AI: ${d.aiText}`;
  const j = l.judgement;
  if (j === undefined) return head;
  if (j === 'refused') return `${head}. Play-out: a move was refused on a redrawn copy.`;
  const rate = (xs: readonly number[]) => (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2);
  return `${head}. Play-out: human ${rate(j.human.results)}, AI ${rate(j.ai.results)}, score gap ${j.scoreGap.toFixed(1)}: ${j.verdict}.`;
}

export async function main(argv: readonly string[], io: Io): Promise<number> {
  let values: { file?: string; playout?: string; horizon?: string; list?: string };
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        file: { type: 'string' },
        playout: { type: 'string', default: '0' },
        horizon: { type: 'string', default: '6' },
        list: { type: 'string', default: '100' },
      },
    }).values;
  } catch (error) {
    io.err(`${messageOf(error)}\n${USAGE}`);
    return 2;
  }
  const playout = Number(values.playout);
  const horizon = Number(values.horizon);
  const list = Number(values.list);
  if (values.file === undefined) {
    io.err(USAGE);
    return 2;
  }
  for (const [name, n, min] of [
    ['--playout', playout, 0],
    ['--horizon', horizon, 1],
    ['--list', list, 0],
  ] as const) {
    if (!Number.isInteger(n) || n < min) {
      io.err(`${name} must be a whole number >= ${min}`);
      return 2;
    }
  }
  let bytes: Uint8Array;
  try {
    bytes = await readFile(path.resolve(values.file));
  } catch (error) {
    io.err(`cannot read ${values.file}: ${messageOf(error)}`);
    return 2;
  }
  const { text, code } = await compareText(bytes, { playout, horizon, list }, io.err);
  io.out(text);
  return code;
}
