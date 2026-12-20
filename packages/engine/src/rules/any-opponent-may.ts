/**
 * "Reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, this creature deals damage to that player equal to that card's
 * mana value. Otherwise, put that card into your hand." (Sin Prodder; CR 701.20a Reveal, 202.3 Mana Value, 120.3 Damage, 101.4, 608.2d): the `revealTopAnyOpponentMay` effect and its
 * `anyOpponentMay` instruction.
 *
 * The effect reveals the top card of the controller's library (a `cardsRevealed` event; with an empty library nothing happens) and queues one instruction with the opponents still in the
 * game, in turn order starting with the one after the controller (the ruling of 2016-04-08). The instruction asks the first of them (`confirmOptional`, purpose `anyOpponentMay`, the
 * card as `subject`); the answer is that opponent's, the AI's included. Accepting ends the process: the card is put into the graveyard and the source of the ability deals that player
 * damage equal to the card's mana value as it was revealed (0 deals none). Declining asks the next opponent; when nobody is left, the card goes into the controller's hand.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, seatsInOrder } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { manaValueOfCost } from './mana-value';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type AnyOpponentMay = Extract<Instruction, { kind: 'anyOpponentMay' }>;

/** The effect: reveal the top card and hand it, with the opponents in turn order, to the instruction that asks them. */
export function runRevealTopAnyOpponentMay(state: GameState, res: ResolutionContext): StepOutcome {
  const top = getSeat(state, res.controller).library[0];
  const card = top === undefined ? undefined : state.objects[top];
  // CR 701.20a: nothing to reveal, so nothing to put anywhere.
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
  // Ruling 2016-04-08 (CR 101.4): each opponent in turn order, starting with the one after the controller; a player who left the game is not asked.
  const seats: SeatId[] = seatsInOrder(state, res.controller).filter((s) => s !== res.controller);
  // CR 202.3: the mana value as the card was revealed (an {X} in a cost counts 0 outside the stack).
  const damage = manaValueOfCost(view.manaCost, card);
  return done(state, events, [{ kind: 'anyOpponentMay', card: top, damage, seats, answer: null }]);
}

/** One opponent's turn of the question: ask, then put the card into the graveyard and deal the damage, or go on with the next opponent. */
export function runAnyOpponentMay(
  state: GameState,
  res: ResolutionContext,
  ins: AnyOpponentMay,
): StepOutcome {
  const [seat, ...rest] = ins.seats;
  // Nobody had the card put into the graveyard: "Otherwise, put that card into your hand."
  if (seat === undefined) return done(state, [], moveInstructions([ins.card], 'hand'));
  const next: Instruction = { ...ins, seats: rest, answer: null };
  // A player who left the game since is not asked (CR 800.4a).
  if (getSeat(state, seat).hasLost) return done(state, [], [next]);
  if (ins.answer === null) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'anyOpponentMay',
        subject: ins.card,
      },
    };
  }
  if (!ins.answer) return done(state, [], [next]);
  // CR 120.3, 608.2d: the card goes to the graveyard, then the source deals that player the damage; nobody else is asked.
  const damage: Effect = { kind: 'dealDamage', amount: ins.damage, to: { kind: 'you' } };
  return done(
    state,
    [],
    [...moveInstructions([ins.card], 'graveyard'), { kind: 'effect', effect: damage, as: seat }],
  );
}
