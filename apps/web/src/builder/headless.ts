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
import type { BuilderSession, DeckLimits } from './session';

/** What the campaign asks for. */
export interface DeckSpec {
  /** The deck in the DM's words: who plays it, its theme and style. */
  readonly description: string;
  /** The commander, when the story fixes it (a character tied to a legendary card). */
  readonly commander?: string;
  /** A boss battle: the only enemy deck allowed a few Game Changers and tutors. */
  readonly boss?: boolean;
  /** Cards the story puts in the deck. */
  readonly mustInclude?: readonly string[];
  /** Cards of the story (a character, an object, a spell) to use if they fit: never forced. */
  readonly storyCards?: readonly string[];
}

export type HeadlessResult =
  | { readonly ok: true; readonly name: string; readonly text: string; readonly report: DeckReport }
  | { readonly ok: false; readonly problem: string };

/** Game Changers and tutors make a deck much stronger: an ordinary enemy has none, a boss at most these. */
export const ENEMY_LIMITS: DeckLimits = { maxGameChangers: 0, maxTutors: 0 };
export const BOSS_LIMITS: DeckLimits = { maxGameChangers: 1, maxTutors: 1 };

export function limitsFor(spec: DeckSpec): DeckLimits {
  return spec.boss === true ? BOSS_LIMITS : ENEMY_LIMITS;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The message Claude gets for a spec. */
export function specMessage(spec: DeckSpec): string {
  const limits = limitsFor(spec);
  const lines = [
    'Build a deck for a story battle in the campaign mode. Nobody will read your reply or answer questions: decide everything yourself, then call finish.',
    `The deck: ${spec.description.trim()}`,
  ];
  if (spec.commander !== undefined) {
    lines.push(
      `Commander: ${spec.commander}. If it cannot be a commander (most planeswalkers cannot) or the game does not support it, choose a supported legendary creature of the same colors that fits the story, and put ${spec.commander} among the other cards if it is supported.`,
    );
  }
  lines.push(
    spec.boss === true
      ? `A boss battle: a strong, focused deck, with at most ${count(limits.maxGameChangers, 'Game Changer')} and ${count(limits.maxTutors, 'tutor')} (none is fine).`
      : 'An ordinary battle: a fair, casual deck with no Game Changers and no tutors.',
  );
  if (spec.mustInclude !== undefined && spec.mustInclude.length > 0) {
    lines.push(`Must include (use must_include): ${spec.mustInclude.join('; ')}`);
  }
  if (spec.storyCards !== undefined && spec.storyCards.length > 0) {
    lines.push(
      `Cards from the story: ${spec.storyCards.join('; ')}. Add each one that fits the deck's colors, plan and limits and that the game supports; leave out any that does not, without looking for a replacement.`,
    );
  }
  return lines.join('\n');
}

const NUDGE = 'Nobody can answer you. Make the deck ready with what you have and call finish now.';

/**
 * Why a finished deck cannot be played: empty when it can. Stricter than legality (support and the caps count too), but not
 * `report.ready`: a deck short of a job (9 ramp cards of 10) is weaker, not unplayable, and `finish` allows it.
 */
function playProblems(report: DeckReport): string[] {
  const problems = report.issues.filter((i) => i.severity === 'error').map((i) => i.message);
  if (report.unsupported.length > 0) {
    problems.push(`the game cannot play ${report.unsupported.map((c) => c.name).join(', ')}.`);
  }
  if (report.tooManyGameChangers) {
    problems.push(`too many Game Changers: ${report.gameChangers.join(', ')}.`);
  }
  if (report.tooManyTutors) problems.push(`too many tutors: ${report.tutors.join(', ')}.`);
  return problems;
}

const repairMessage = (problems: readonly string[]) =>
  `The deck you finished cannot be played: ${problems.join(' ')} Fix this (choose another commander if the commander is the problem), then call finish again.`;

export async function buildDeckFromSpec(options: {
  readonly api: BuilderApi;
  readonly session: BuilderSession;
  readonly spec: DeckSpec;
  readonly onEvent?: (event: BuilderEvent) => void;
  readonly onUsage?: (usage: BuilderUsage) => void;
}): Promise<HeadlessResult> {
  // Code holds the caps, whatever targets Claude asks for.
  options.session.setLimits(limitsFor(options.spec));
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
  // Finished, but unplayable: Claude hears why, once.
  const wrong = options.session.current;
  if (result.finished !== null && result.problem === null && wrong !== null) {
    const problems = playProblems(wrong.report);
    if (problems.length > 0) result = await turn(repairMessage(problems));
  }
  const current = options.session.current;
  if (result.finished === null || current === null) {
    return { ok: false, problem: result.problem ?? 'Claude did not finish the deck.' };
  }
  const problems = playProblems(current.report);
  if (problems.length > 0) {
    return {
      ok: false,
      problem: `The deck Claude finished cannot be played: ${problems.join(' ')}`,
    };
  }
  return {
    ok: true,
    name: result.finished.name,
    text: result.finished.text,
    report: current.report,
  };
}
