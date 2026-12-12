/**
 * What the dice overlay shows (issue 745), read from the events the page already receives: the die rolls (`dieRolled`, CR 706.2) and coin
 * flips (`coinFlipped`, CR 705.2) of one snapshot, grouped by who rolled, with the words over them. Pure; the overlay is `DiceRolls.tsx`.
 * Rolls are public (both players see the result, as at a real table), so a page at a table of several humans gets them too
 * (`stepsForSeat`). The log keeps its own line for each roll; the overlay only makes it hard to miss.
 */
import type { SeatId } from '@commander-arena/engine';
import type { AppliedStep } from '../../game/protocol';
import { startNameOf } from '../../game/seat-name';

export type Roll =
  | {
      readonly kind: 'die';
      readonly key: string;
      readonly sides: number;
      /** The natural result (CR 706.2). */
      readonly result: number;
      /** What the roll added to it (Danse Macabre), when it did. */
      readonly modifier?: number;
      /** The result the abilities read: the natural result plus the modifier. */
      readonly total: number;
    }
  | {
      readonly kind: 'coin';
      readonly key: string;
      readonly call: 'heads' | 'tails' | null;
      readonly result: 'heads' | 'tails';
      /** Null for a flip nobody called. */
      readonly won: boolean | null;
    };

/** The rolls one seat made in a row. */
export interface RollGroup {
  readonly key: string;
  readonly seat: SeatId;
  readonly rolls: readonly Roll[];
}

/** The most dice and coins one overlay shows: "roll ten d20" must still fit on the screen; the log has every one. */
export const MAX_ROLLS = 12;

/** Timing at Normal speed, in milliseconds: the tumble, one face of it, and how long the result stays after it. */
export const ROLL_TIMING = { tumble: 900, frame: 90, hold: 2200 } as const;

/** The rolls of a snapshot's steps, in the order they happened, a new group each time another seat rolls. */
export function rollsOf(steps: readonly AppliedStep[]): RollGroup[] {
  const groups: { key: string; seat: SeatId; rolls: Roll[] }[] = [];
  let shown = 0;
  for (const [s, step] of steps.entries()) {
    for (const [e, event] of step.events.entries()) {
      if (shown >= MAX_ROLLS) return groups;
      let roll: Roll;
      const key = `${s}.${e}`;
      if (event.kind === 'dieRolled') {
        roll = {
          kind: 'die',
          key,
          sides: event.sides,
          result: event.result,
          ...(event.modifier === undefined ? {} : { modifier: event.modifier }),
          total: event.result + (event.modifier ?? 0),
        };
      } else if (event.kind === 'coinFlipped') {
        roll = { kind: 'coin', key, call: event.call, result: event.result, won: event.won };
      } else {
        continue;
      }
      const last = groups.at(-1);
      if (last !== undefined && last.seat === event.seat) last.rolls.push(roll);
      else groups.push({ key, seat: event.seat, rolls: [roll] });
      shown += 1;
    }
  }
  return groups;
}

/** "a d20", "2d6", "a d6 and a d20": the dice of a group by their number of sides, in the order rolled. */
function diceWords(rolls: readonly Roll[]): string | null {
  const bySides = new Map<number, number>();
  for (const roll of rolls) {
    if (roll.kind === 'die') bySides.set(roll.sides, (bySides.get(roll.sides) ?? 0) + 1);
  }
  if (bySides.size === 0) return null;
  return [...bySides]
    .map(([sides, count]) => (count === 1 ? `a d${sides}` : `${count}d${sides}`))
    .join(' and ');
}

/** "You roll a d20", "The opponent flips 2 coins", "You roll a d6 and flip a coin". */
export function rollHeadline(group: RollGroup, viewer: SeatId, seatCount: number): string {
  const you = group.seat === viewer;
  const dice = diceWords(group.rolls);
  const coins = group.rolls.filter((roll) => roll.kind === 'coin').length;
  const parts: string[] = [];
  if (dice !== null) parts.push(`${you ? 'roll' : 'rolls'} ${dice}`);
  if (coins > 0)
    parts.push(`${you ? 'flip' : 'flips'} ${coins === 1 ? 'a coin' : `${coins} coins`}`);
  return `${startNameOf(group.seat, viewer, seatCount)} ${parts.join(' and ')}`;
}

/** "17", "17 + 2 = 19", "tails (lost)": the result of one roll in words. */
export function rollResultText(roll: Roll): string {
  if (roll.kind === 'coin')
    return roll.won === null ? roll.result : `${roll.result} (${roll.won ? 'won' : 'lost'})`;
  if (roll.modifier === undefined) return String(roll.result);
  const sign = roll.modifier < 0 ? '-' : '+';
  return `${roll.result} ${sign} ${Math.abs(roll.modifier)} = ${roll.total}`;
}

/** Every group and result in one sentence each, for a screen reader. */
export function rollAnnouncement(
  groups: readonly RollGroup[],
  viewer: SeatId,
  seatCount: number,
): string {
  return groups
    .map(
      (group) =>
        `${rollHeadline(group, viewer, seatCount)}: ${group.rolls.map(rollResultText).join(', ')}.`,
    )
    .join(' ');
}

/**
 * The faces a die shows while it tumbles, `count` of them, ending on `result` and never the same face twice in a row. Picked from `seed`, not
 * at random, so the same roll always tumbles the same way.
 */
export function tumbleFaces(sides: number, result: number, count: number, seed: number): number[] {
  const faces = new Array<number>(Math.max(count, 1)).fill(result);
  if (sides < 2) return faces;
  let state = (seed * 2654435761 + sides * 40503 + result * 97) >>> 0;
  for (let i = faces.length - 2; i >= 0; i -= 1) {
    state = (state * 1103515245 + 12345) >>> 0;
    const next = faces[i + 1] ?? result;
    // A face among the other `sides - 1`: skip over the face that follows it.
    const face = 1 + ((state >>> 8) % (sides - 1));
    faces[i] = face >= next ? face + 1 : face;
  }
  return faces;
}

/** How long the overlay stays, in milliseconds: the tumble (when the page may move) and then the result, scaled by the animation speed. */
export function rollDuration(scale: number, motion: boolean): number {
  return ((motion ? ROLL_TIMING.tumble : 0) + ROLL_TIMING.hold) * scale;
}
