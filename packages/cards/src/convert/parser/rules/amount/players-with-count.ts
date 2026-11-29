/**
 * Amounts of the players with a count this turn (Smuggler's Share): "for each opponent who drew two or more cards this turn", "for each opponent who had two or more lands enter the
 * battlefield under their control this turn". The engine's `playerCount` of a `playersWithTurnCount` selector (CR 121.1, 400.7, 102.2, 608.2c).
 */
import {
  fail,
  type ParseContext,
  type ParseResult,
  type Parser,
  pattern,
  sequence,
} from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

const WORDS = ['two', 'three', 'four', 'five'];

/** "two or more": the number, at least two (a count of one is said without "or more"). */
const AT_LEAST: Parser<number> = (ctx, pos) => {
  const r = pattern(/(\d+|two|three|four|five) or more /iu)(ctx, pos);
  if (!r.ok) return r;
  const word = (r.value[1] ?? '').toLowerCase();
  const n = WORDS.includes(word) ? WORDS.indexOf(word) + 2 : Number(word);
  return n >= 2 ? { ok: true, value: n, pos: r.pos } : fail(ctx, pos);
};

const DRAWN = pattern(new RegExp(`cards this turn${BOUNDARY}`, 'iu'));

const LANDS_ENTERED = pattern(
  new RegExp(`lands enter the battlefield under their control this turn${BOUNDARY}`, 'iu'),
);

interface Count {
  readonly what: 'cardsDrawn' | 'landsEntered';
  readonly atLeast: number;
}

/** "who drew N or more cards this turn" or "who had N or more lands enter the battlefield under their control this turn", after the head. */
function countTail(ctx: ParseContext, pos: number): ParseResult<Count> {
  const drew = sequence(pattern(/ who drew /iu), AT_LEAST, DRAWN)(ctx, pos);
  if (drew.ok) {
    return { ok: true, value: { what: 'cardsDrawn', atLeast: drew.value[1] }, pos: drew.pos };
  }
  const had = sequence(pattern(/ who had /iu), AT_LEAST, LANDS_ENTERED)(ctx, pos);
  if (had.ok) {
    return { ok: true, value: { what: 'landsEntered', atLeast: had.value[1] }, pos: had.pos };
  }
  return fail(ctx, pos);
}

const FOR_EACH_OPPONENT: Parser<IrAmount> = (ctx, pos) => {
  const head = pattern(/for each opponent/iu)(ctx, pos);
  if (!head.ok) return head;
  const r = countTail(ctx, head.pos);
  if (!r.ok) return r;
  const span = { start: pos, end: r.pos };
  const noun: IrNoun = {
    kind: 'noun',
    det: 'playersWithTurnCount',
    filter: { raw: ctx.text.slice(pos, r.pos) },
    upTo: false,
    plural: true,
    other: false,
    whoGroup: 'eachOpponent',
    turnCount: r.value,
    span,
    rule: 'amount.for-each-opponent-with-count',
  };
  return { ok: true, value: { kind: 'playerCount', of: noun, span }, pos: r.pos };
};

/**
 * `amount.for-each-opponent-with-count`: "for each opponent who drew two or more cards this turn", "for each opponent who had two or more lands enter the battlefield under their control
 * this turn" (CR 121.1, 400.7, 102.2, 608.2c): the opponents still in the game whose count of cards drawn (`SeatState.cardsDrawnThisTurn`), or of lands that entered under their control
 * (`TurnLog.entered`), reaches the number, as the instruction runs. The engine's `playerCount` of a `playersWithTurnCount` selector. Not read: "for each player" (the controller is one),
 * "one or more" (a count of one is said "who drew a card"), another span ("last turn", none), another thing counted, a singular "land".
 */
export const AMOUNT_FOR_EACH_OPPONENT_WITH_COUNT = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-with-count',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 121.1 (Drawing a Card)',
    'CR 400.7 (Zones)',
    'CR 102.2 (Players)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each opponent who drew two or more cards this turn',
    'for each opponent who drew 3 or more cards this turn',
    'for each opponent who had two or more lands enter the battlefield under their control this turn',
  ],
  rejects: [
    'for each opponent who drew two or more cards',
    'for each opponent who drew two or more cards last turn',
    'for each opponent who drew one or more cards this turn',
    'for each opponent who drew a card this turn',
    'for each player who drew two or more cards this turn',
    'for each opponent who had two or more lands enter the battlefield this turn',
    'for each opponent who had two or more land enter the battlefield under their control this turn',
    'for each opponent who had two or more creatures enter the battlefield under their control this turn',
    'for each opponents who drew two or more cards this turn',
  ],
  parse: FOR_EACH_OPPONENT,
});

export const PLAYERS_WITH_COUNT_AMOUNT_RULES = [AMOUNT_FOR_EACH_OPPONENT_WITH_COUNT];
