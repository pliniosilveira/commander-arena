/** Pure text for the game-over screen. */
import type { GameResult, GameView, LossReason, SeatId } from '@commander-arena/engine';
import type { BattleResult } from '../../campaign/schema';
import type { LogEntry, Snapshot } from '../../game/protocol';
import { NO_VIEWER, seatNameOf } from '../../game/seat-name';

export type Outcome = 'win' | 'lose' | 'draw';

export function outcomeFor(result: GameResult, viewer: SeatId): Outcome {
  if (result.kind === 'draw') return 'draw';
  return result.winner === viewer ? 'win' : 'lose';
}

export const OUTCOME_TITLE: Readonly<Record<Outcome, string>> = {
  win: 'You win',
  lose: 'You lose',
  draw: 'Draw',
};

/** Who lost, as the sentences of the end screen need it: you, or an opponent by name. */
type Loser =
  | { readonly you: true }
  | { readonly you: false; readonly subject: string; readonly object: string };

const REASONS: Readonly<Record<LossReason, (who: Loser) => string>> = {
  life: (w) => (w.you ? 'You were reduced to 0 life.' : `${w.subject} was reduced to 0 life.`),
  emptyLibrary: (w) =>
    w.you ? 'You drew from an empty library.' : `${w.subject} drew from an empty library.`,
  poison: (w) =>
    w.you ? 'You got 10 or more poison counters.' : `${w.subject} got 10 or more poison counters.`,
  commanderDamage: (w) =>
    w.you
      ? 'You took 21 or more damage from one commander.'
      : `${w.subject} took 21 or more damage from one commander.`,
  concede: (w) => (w.you ? 'You conceded.' : `${w.subject} conceded.`),
  effect: (w) => (w.you ? 'An effect made you lose the game.' : `An effect made ${w.object} lose.`),
};

/** "The opponent" in a two-player game, "Opponent 2" with more seats. */
function loserNamed(seat: SeatId, viewer: SeatId, seatCount: number): Loser {
  if (seat === viewer) return { you: true };
  if (seatCount <= 2 && viewer !== NO_VIEWER)
    return { you: false, subject: 'The opponent', object: 'the opponent' };
  const name = seatNameOf(seat, viewer, seatCount);
  return { you: false, subject: name, object: name };
}

/** Why `seat` lost, in one sentence. */
export function lossText(
  reason: LossReason,
  seat: SeatId,
  viewer: SeatId,
  seatCount: number,
): string {
  return REASONS[reason](loserNamed(seat, viewer, seatCount));
}

const LOSS_LINE = /the game \((\w+)\)/;

/**
 * Why the game ended, read from the `playerLost` log line the page already has (its text ends in
 * "(reason)"). When you lost it is your own line, even if opponents left the game before you; when
 * you won it is the line of the opponent who lost last, named by number once there are more than two
 * seats. Null for a draw or when no such line is found.
 */
export function lossReason(
  log: readonly LogEntry[],
  result: GameResult,
  viewer: SeatId,
  seatCount = 2,
): string | null {
  if (result.kind !== 'win') return null;
  const youLost = result.winner !== viewer;
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i];
    if (entry === undefined || entry.seat === null) continue;
    // The viewer's own loss line when they lost; otherwise the last opponent's.
    if (youLost ? entry.seat !== viewer : entry.seat === viewer) continue;
    const reason = LOSS_LINE.exec(entry.text)?.[1];
    if (reason !== undefined && reason in REASONS) {
      return lossText(reason as LossReason, entry.seat, viewer, seatCount);
    }
  }
  return null;
}

/**
 * The result as the viewer's own: a player who left a game the AI players finished without them (`Snapshot.playOn`) lost it,
 * also when it ends in a draw between the others.
 */
export function ownResult(
  result: GameResult,
  viewer: SeatId,
  playOn: Snapshot['playOn'],
): GameResult {
  if (playOn === undefined || result.kind === 'win') return result;
  return { kind: 'win', winner: viewer === 0 ? 1 : 0 };
}

/**
 * With more than two seats, a loss ends the game for the human at once; the screen says so, and what became of the game once the
 * AI players went on with it.
 */
export function eliminationNote(
  outcome: Outcome,
  result: GameResult,
  viewer: SeatId,
  seatCount: number,
  playOn: Snapshot['playOn'],
): string | null {
  if (outcome !== 'lose' || seatCount <= 2) return null;
  if (playOn === 'finished') {
    return result.kind === 'draw'
      ? 'The game went on without you and ended in a draw.'
      : `The game went on without you: ${seatNameOf(result.winner, viewer, seatCount)} won.`;
  }
  if (playOn === 'running') return 'You are eliminated. The AI players have not finished the game.';
  return 'You are eliminated, so the game ends for you.';
}

/** What the story is told when the player left a battle before its end. */
export const LEFT_BATTLE = 'The player left the battle before it ended.';

/**
 * A campaign battle's result as the story is told it (issue 1175): who won, on which turn, the life totals at the end and how it
 * ended. A battle is a game of two seats: the player and the enemy. While the game is still on: null, or a loss when the player
 * is `leaving` it.
 */
/** At most this many lines of the game reach the DM. */
const MOMENT_CAP = 12;

/** Log lines that make a story: a spell cast, an attack, a creature dying. Not lands, life totals or turns. */
const STORY_LINE = /\b(cast|casts|attack with|attacks with|dies)\b/;

/**
 * A few moments of the game for the DM (issue 1175): the spells cast, the attacks and the creatures that died, spread over the
 * whole game so the start and the end are both there. Numbers in brackets (commander tax, an attacker's number) are dropped.
 */
export function battleMoments(log: readonly LogEntry[]): string[] {
  const lines = log
    .filter((entry) => entry.level === 'major' && STORY_LINE.test(entry.text))
    .filter((entry) => !entry.text.endsWith('with nothing.'))
    .map((entry) => entry.text.replace(/\s*\([^)]*\)/g, '').slice(0, 200));
  if (lines.length <= MOMENT_CAP) return lines;
  const step = (lines.length - 1) / (MOMENT_CAP - 1);
  return Array.from({ length: MOMENT_CAP }, (_, i) => lines[Math.round(i * step)] ?? '');
}

export function battleResultOf(
  view: GameView,
  log: readonly LogEntry[],
  claude: boolean,
  leaving = false,
): BattleResult | null {
  const result = view.result;
  if (result === null && !leaving) return null;
  const viewer = view.viewer;
  const enemy = view.seats.find((_, index) => index !== viewer);
  return {
    outcome: result === null ? 'lose' : outcomeFor(result, viewer),
    reason: result === null ? LEFT_BATTLE : lossReason(log, result, viewer, view.seats.length),
    turn: view.turn,
    playerLife: view.seats[viewer]?.life ?? 0,
    enemyLife: enemy?.life ?? 0,
    claude,
    moments: battleMoments(log),
  };
}
