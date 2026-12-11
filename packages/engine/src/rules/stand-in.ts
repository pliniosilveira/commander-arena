/**
 * CR 800.4g (Leaving the game, a choice of a player who has left): when a resolving spell or ability needs a player who has left the game to make a choice other than one about a
 * cost, its controller chooses another player to make it; when the player who left was an opponent of the controller, the player chosen is another opponent if one is left.
 *
 * Every question of a resolution falls into one of three kinds:
 * - about a cost, paying it or whether to pay it (`isCostQuestion`): CR 800.4f, the cost is not paid; never handed on (rules/pay-unless.ts, rules/leave-resume.ts);
 * - about what the player who left owned or controlled (discarding from their hand, sacrificing, separating their creatures, their revealed clash card): those objects left the
 *   game with them (CR 800.4a), so the instruction that asks finds nothing to choose from and asks nobody, as for any player with nothing to choose. "Each opponent may [do
 *   something]" (`playersMay`) is of this kind too: the offer is what they would do themselves, run as them, and a player who has left does nothing (CR 800.4a, 800.4b);
 * - any other choice (separating someone else's cards into piles, picking a pile, choosing a card that is not theirs, "each player may choose", a vote): handed on here.
 *
 * As an instruction asks a player who has left such a choice (`handOn`, from `continueResolution`), a `chooseStandIn` instruction is queued ahead of it: the controller is asked
 * (a `chooseOption` decision of purpose `standIn`, options `seat:<n>`), unless only one player can be chosen. The answer is `ResolutionContext.standIn`, and the question the
 * instruction asks is then asked of that player, with `onBehalfOf` naming the one who left; the answer is taken as theirs (rules/api.ts), so "that player" in the rest of the
 * text still means the player who left (CR 800.4i). The stand-in makes that one choice: `standIn` is cleared as the next instruction is done, and a later choice of the same
 * player asks the controller again. A stand-in who leaves in turn is replaced the same way.
 */
import type { SeatId } from '../ids';
import type { NewDecision, PendingDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type ChooseStandIn = Extract<Instruction, { kind: 'chooseStandIn' }>;

/** The option of the `standIn` question that stands for `seat`. */
export const standInOption = (seat: SeatId): string => `seat:${seat}`;

/** The purposes of a `confirmOptional` question that ask whether to pay a cost (CR 800.4f). */
const COST_PURPOSES: ReadonlySet<string> = new Set([
  'kicker',
  'ward',
  'counterUnlessPays',
  'unlessPays',
  'mayPay',
  'costChoice',
  'buyback',
  'offspring',
]);

/** Whether the question asks a player to pay a cost or whether to pay it (CR 800.4f), which a player who left never does and nobody does for them. */
export function isCostQuestion(d: NewDecision | PendingDecision): boolean {
  switch (d.kind) {
    case 'payMana':
    case 'choosePayOptions':
      return true;
    case 'confirmOptional':
      return d.cost !== undefined || (d.purpose !== undefined && COST_PURPOSES.has(d.purpose));
    case 'chooseOption':
      return d.purpose === 'lifePaid' || d.forCost === true;
    case 'choosePermanent':
    case 'chooseCards':
      return d.forCost === true;
    case 'chooseX':
      // "Choose a number" and "draw up to N" are choices; every other X is announced as a cost is paid, or is the amount paid ("pay any amount").
      return d.purpose !== 'drawUpTo' && d.purpose !== 'chooseNumber';
    default:
      return false;
  }
}

/**
 * The players who can make the choice of `left`, in seat order: every other player still in the game, and only the opponents of the controller among them when `left` was one
 * and one is left (CR 800.4g). In a free-for-all game every other player is an opponent (CR 102.2, 806), so `left`, who is not the controller, was one.
 */
export function standInCandidates(state: GameState, controller: SeatId, left: SeatId): SeatId[] {
  const inGame = state.seats
    .map((s) => s.id)
    .filter((seat) => seat !== left && !getSeat(state, seat).hasLost);
  const opponents = inGame.filter((seat) => seat !== controller);
  return left !== controller && opponents.length > 0 ? opponents : inGame;
}

/**
 * What a question of the resolution becomes when it asks a player who has left the game (CR 800.4g): asked of the stand-in already chosen for them (`ask`), or preceded by the
 * question to the controller (`choose`). Null when nothing changes: the player is in the game, the question is about a cost, the controller has left too, or nobody can be chosen.
 */
export function handOn(
  state: GameState,
  res: ResolutionContext,
  needs: NewDecision,
):
  | { readonly kind: 'ask'; readonly decision: NewDecision }
  | { readonly kind: 'choose'; readonly instruction: ChooseStandIn }
  | null {
  const left = needs.seat;
  if (
    !getSeat(state, left).hasLost ||
    getSeat(state, res.controller).hasLost ||
    needs.onBehalfOf !== undefined ||
    isCostQuestion(needs)
  ) {
    return null;
  }
  const standing = res.standIn;
  if (standing !== undefined && standing.for === left && !getSeat(state, standing.by).hasLost) {
    return { kind: 'ask', decision: { ...needs, seat: standing.by, onBehalfOf: left } };
  }
  const candidates = standInCandidates(state, res.controller, left);
  const [only] = candidates;
  if (only === undefined) return null;
  return {
    kind: 'choose',
    instruction: {
      kind: 'chooseStandIn',
      seat: res.controller,
      for: left,
      candidates,
      chosen: candidates.length === 1 ? only : null,
    },
  };
}

/** The instruction `chooseStandIn`: asks the controller who makes the choice of the player who left, until answered; once answered, tells who was chosen. */
export function runChooseStandIn(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseStandIn,
): StepOutcome {
  const candidates = ins.candidates.filter((seat) => !getSeat(state, seat).hasLost);
  if (ins.chosen !== null && candidates.includes(ins.chosen)) {
    const event: GameEvent = {
      kind: 'standInChosen',
      seat: ins.seat,
      for: ins.for,
      by: ins.chosen,
      source: res.object,
    };
    return done(state, [event]);
  }
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseOption',
      seat: ins.seat,
      purpose: 'standIn',
      options: candidates.map(standInOption),
      standInFor: ins.for,
      source: res.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
    },
  };
}

/** The resolution after an instruction is done: `standIn` is set by an answered `chooseStandIn`, and cleared by any other instruction, so it lasts for one choice. */
export function afterInstruction(res: ResolutionContext, head: Instruction): ResolutionContext {
  if (head.kind === 'chooseStandIn' && head.chosen !== null) {
    return { ...res, standIn: { for: head.for, by: head.chosen } };
  }
  if (res.standIn === undefined) return res;
  const { standIn: _done, ...rest } = res;
  return rest;
}
