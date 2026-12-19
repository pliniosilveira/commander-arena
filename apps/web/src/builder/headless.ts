/**
 * The deck builder with no screen (issue 1174): the campaign (issue 1175) asks for a deck from a battle spec and gets a
 * finished, ready decklist back, or the reason there is none. Same session, tools and loop as "Build a deck with
 * Claude"; the message tells Claude that nobody will answer questions, so it decides by itself and calls `finish`.
 */
import type { DeckReport } from '@commander-arena/cards';
import {
  type BuilderApi,
  type BuilderEvent,
  type BuilderUsage,
  type HistoryMessage,
  runTurn,
} from './agent';
import type { BuilderSession } from './session';

export type PowerLevel = 'casual' | 'upgraded' | 'high';

/** What the campaign asks for. */
export interface DeckSpec {
  /** The deck in the DM's words: who plays it, its theme and style. */
  readonly description: string;
  /** The commander, when the story fixes it (a character tied to a legendary card). */
  readonly commander?: string;
  readonly powerLevel?: PowerLevel;
  /** Cards the story puts in the deck. */
  readonly mustInclude?: readonly string[];
}

export type HeadlessResult =
  | { readonly ok: true; readonly name: string; readonly text: string; readonly report: DeckReport }
  | { readonly ok: false; readonly problem: string };

const POWER: Record<PowerLevel, string> = {
  casual: 'casual (max_game_changers 0)',
  upgraded: 'upgraded (at most 3 Game Changers)',
  high: 'high power (no Game Changer cap)',
};

/** The message Claude gets for a spec. */
export function specMessage(spec: DeckSpec): string {
  const lines = [
    'Build a deck for a story battle in the campaign mode. Nobody will read your reply or answer questions: decide everything yourself, then call finish.',
    `The deck: ${spec.description.trim()}`,
  ];
  if (spec.commander !== undefined) lines.push(`Commander: ${spec.commander}`);
  if (spec.powerLevel !== undefined) lines.push(`Power level: ${POWER[spec.powerLevel]}`);
  if (spec.mustInclude !== undefined && spec.mustInclude.length > 0) {
    lines.push(`Must include (use must_include): ${spec.mustInclude.join('; ')}`);
  }
  return lines.join('\n');
}

const NUDGE = 'Nobody can answer you. Make the deck ready with what you have and call finish now.';

export async function buildDeckFromSpec(options: {
  readonly api: BuilderApi;
  readonly session: BuilderSession;
  readonly spec: DeckSpec;
  readonly onEvent?: (event: BuilderEvent) => void;
  readonly onUsage?: (usage: BuilderUsage) => void;
}): Promise<HeadlessResult> {
  const history: HistoryMessage[] = [];
  const turn = (message: string) =>
    runTurn({
      api: options.api,
      session: options.session,
      history,
      message,
      ...(options.onEvent === undefined ? {} : { onEvent: options.onEvent }),
      ...(options.onUsage === undefined ? {} : { onUsage: options.onUsage }),
    });
  let result = await turn(specMessage(options.spec));
  // Claude stopped without finishing (it asked something, or ran out of steps): one nudge, then give up.
  if (result.finished === null && result.problem === null) result = await turn(NUDGE);
  const current = options.session.current;
  if (result.finished === null || current === null) {
    return { ok: false, problem: result.problem ?? 'Claude did not finish the deck.' };
  }
  if (!current.report.ready) {
    return { ok: false, problem: 'The deck Claude finished is not ready to play.' };
  }
  return {
    ok: true,
    name: result.finished.name,
    text: result.finished.text,
    report: current.report,
  };
}
