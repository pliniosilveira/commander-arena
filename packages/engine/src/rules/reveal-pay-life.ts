/**
 * "Repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that
 * card. Otherwise, put it into your hand." (Protection Racket; CR 701.20a Reveal, 202.3 Mana Value, 119.4 Life, 101.4): the `revealTopPayLife` effect and its `revealPayLife` instruction.
 *
 * The effect only names the players, in the order of CR 101.4, and queues one instruction for all of them. The instruction does one turn of the process and queues the next, because the
 * next card to reveal is the one the answer of this turn left on top of the library. A turn: the controller reveals the top card of their library (a `cardsRevealed` event; with an empty
 * library nothing is revealed and the process ends, as there is nothing to reveal for the players after either); the first player is asked whether to pay life equal to the mana value of the
 * card as it was revealed, the same question and payment as "you may pay [life]" (`rules/pay-unless.ts`, purpose 'mayPay'). A player whose life total is below the amount cannot pay (CR 119.4)
 * and is not asked; a card of mana value 0 costs no life and is still asked, as a payment of 0 life is always possible. Paying exiles the card, not paying (or not being able to) puts it
 * into the hand of the controller of the effect, not the player who was asked.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { manaValueOfCost } from './mana-value';
import { resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type RevealTopPayLife = Extract<Effect, { kind: 'revealTopPayLife' }>;
type RevealPayLife = Extract<Instruction, { kind: 'revealPayLife' }>;

/** The effect: the players of the process, in order, handed to the instruction that runs it one player at a time. */
export function runRevealTopPayLife(
  state: GameState,
  effect: RevealTopPayLife,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = resolvePlayers(state, effect.players, ctx, targets);
  return done(state, [], seats.length === 0 ? [] : [{ kind: 'revealPayLife', seats }]);
}

/** One turn of the process: reveal, ask the first player, and queue the rest of the players after the answer. */
export function runRevealPayLife(
  state: GameState,
  res: ResolutionContext,
  instruction: RevealPayLife,
): StepOutcome {
  const [payer, ...rest] = instruction.seats;
  if (payer === undefined) return done(state);
  const top = getSeat(state, res.controller).library[0];
  const card = top === undefined ? undefined : state.objects[top];
  // CR 701.20a: nothing to reveal, so nothing to pay for, here or on the turns after this one.
  if (top === undefined || card === undefined || card.card === null) return done(state);
  const view = derive(state, card);
  const events: GameEvent[] = [
    {
      kind: 'cardsRevealed',
      seat: res.controller,
      cards: [card.card],
      names: [view.name],
      from: 'library',
    },
  ];
  // CR 202.3: the mana value as the card was revealed (an {X} in a cost counts 0 outside the stack).
  const life = manaValueOfCost(view.manaCost, card);
  const next: Instruction[] =
    rest.length === 0 ? [] : [{ kind: 'revealPayLife', seats: rest as readonly SeatId[] }];
  return done(state, events, [
    {
      kind: 'unlessPays',
      seat: payer,
      cost: [{ kind: 'payLife', amount: life }],
      stage: 'ask',
      effect: { kind: 'sequence', effects: [] },
      optional: false,
      ifPaid: true,
      whenPaid: moveInstructions([top], 'exile'),
      otherwise: moveInstructions([top], 'hand', 'top', false, undefined),
    },
    ...next,
  ]);
}
