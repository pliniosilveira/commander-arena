/**
 * Words for "[do something] unless [that player] pays [cost]" (CR 118.12a, `unlessPays`, D-111),
 * read from the effect's AST. The same effect is worded from two seats: the payer is asked first
 * ("Pay {1} or Opponent draws a card?") and the controller of the ability is asked "you may" after
 * (an `optional` effect: "Opponent didn't pay {1}. Draw a card?"). Only the effects the words know
 * (draw, discard, gain life, lose life with a whole-number amount) are said; any other gives null
 * and the caller words the question without the effect, never guessing at it.
 */
import type { Effect, PlayerSelector, SeatId } from '@commander-arena/engine';
import { seatNameOf } from './seat-name';

export type UnlessEffect = Extract<Effect, { kind: 'unlessPays' }>;

/** The table the words are read at: who is looking and how many seats there are (more than two number the opponents). */
export interface UnlessSeats {
  readonly viewer: SeatId;
  readonly seatCount: number;
}

/** The `unlessPays` effect of an ability's effect: the effect itself or one step of a sequence. */
export function findUnless(effect: Effect): UnlessEffect | null {
  if (effect.kind === 'unlessPays') return effect;
  if (effect.kind === 'sequence') {
    for (const step of effect.effects) {
      const found = findUnless(step);
      if (found !== null) return found;
    }
  }
  return null;
}

const same = (a: PlayerSelector, b: PlayerSelector): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** With two seats the opponent of a player is the other seat; with more there is no single one. */
const otherSeat = (seat: SeatId, seats: UnlessSeats): SeatId | null =>
  seats.seatCount <= 2 ? (seat === 0 ? 1 : 0) : null;

/**
 * Who a sentence is about: a seat, an opponent whose seat the words cannot tell ('opponent'), every opponent
 * ('opponents') or every player ('each').
 */
type Subject = SeatId | 'opponent' | 'opponents' | 'each';

/** Who a player selector of the effect names, or null when it cannot be told. */
function whoIs(
  selector: PlayerSelector,
  unless: UnlessEffect,
  controller: SeatId,
  payer: SeatId | null,
  seats: UnlessSeats,
): Subject | null {
  if (same(selector, unless.player)) return payer ?? 'opponent';
  switch (selector.kind) {
    case 'you':
      return controller;
    case 'eachOpponent':
      return otherSeat(controller, seats) ?? 'opponents';
    case 'eachPlayer':
      return 'each';
    default:
      return null;
  }
}

/**
 * The payer: given by the question for the payer, else read from the effect. Null when it is one of several
 * opponents and the effect does not say which (three or more seats).
 */
export function payerOf(
  unless: UnlessEffect,
  controller: SeatId,
  asked: SeatId | null,
  seats: UnlessSeats,
): SeatId | null {
  if (asked !== null) return asked;
  return unless.player.kind === 'you' ? controller : otherSeat(controller, seats);
}

/** A subject as the start of a sentence: "You", "Opponent", "Opponent 2", "An opponent", "Each opponent". */
export function subjectText(subject: Subject, seats: UnlessSeats): string {
  if (subject === 'opponent') return 'An opponent';
  if (subject === 'opponents') return 'Each opponent';
  if (subject === 'each') return 'Each player';
  return seatNameOf(subject, seats.viewer, seats.seatCount);
}

const amountOf = (n: unknown): number | null => (typeof n === 'number' ? n : null);

/** The effect as an imperative: "draw a card", "lose 2 life"; null for an effect the words do not know. */
export function effectBase(effect: Effect): string | null {
  switch (effect.kind) {
    case 'draw': {
      const n = amountOf(effect.count);
      return n === null ? null : `draw ${n === 1 ? 'a card' : `${n} cards`}`;
    }
    case 'discard': {
      const n = amountOf(effect.count);
      return n === null ? null : `discard ${n === 1 ? 'a card' : `${n} cards`}`;
    }
    case 'gainLife': {
      const n = amountOf(effect.amount);
      return n === null ? null : `gain ${n} life`;
    }
    case 'loseLife': {
      const n = amountOf(effect.amount);
      return n === null ? null : `lose ${n} life`;
    }
    default:
      return null;
  }
}

/** The player the effect is about (the controller in "you may draw"), for the effect's own selector. */
function effectPlayer(effect: Effect): PlayerSelector | null {
  return effect.kind === 'draw' ||
    effect.kind === 'discard' ||
    effect.kind === 'gainLife' ||
    effect.kind === 'loseLife'
    ? effect.player
    : null;
}

/** "draw" to "draws": the third person of the first word of the imperative. */
function thirdPerson(base: string): string {
  const [verb = '', ...rest] = base.split(' ');
  return [`${verb}${verb.endsWith('s') ? 'es' : 's'}`, ...rest].join(' ');
}

/**
 * What happens if the payer does not pay, as a sentence: "Opponent draws a card", "You lose 2 life",
 * "Opponent may draw a card" for an optional effect; "Opponent 2 draws a card" at a table of three or more.
 * `payer` is null when it is an opponent whose seat the words cannot tell. Null when the effect or its player
 * cannot be told.
 */
export function unlessResultText(
  unless: UnlessEffect,
  controller: SeatId,
  payer: SeatId | null,
  seats: UnlessSeats,
): { readonly subject: string; readonly base: string; readonly text: string } | null {
  const base = effectBase(unless.effect);
  const selector = effectPlayer(unless.effect);
  if (base === null || selector === null) return null;
  const who = whoIs(selector, unless, controller, payer, seats);
  if (who === null) return null;
  const subject = subjectText(who, seats);
  const text =
    unless.optional === true
      ? `${subject} may ${base}`
      : who === seats.viewer
        ? `${subject} ${base}`
        : `${subject} ${thirdPerson(base)}`;
  return { subject, base, text };
}

/** A sentence in the middle of another: "You lose 2 life" after "or" or ";" is "you lose 2 life". */
export function inSentence(text: string): string {
  return text.startsWith('You ') ? `you ${text.slice(4)}` : text;
}
