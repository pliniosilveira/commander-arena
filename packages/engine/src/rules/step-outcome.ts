/** What running one instruction of a resolving spell or ability produced. */
import type { Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision, VoteCast } from '../state/decisions';
import type { GameEvent } from '../state/events';
import type {
  CoinTally,
  GameState,
  Instruction,
  SecretNumber,
  ThisWayCounts,
} from '../state/types';

export interface StepOutcome {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  /** Instructions to run next, ahead of the rest of the queue. */
  readonly front: readonly Instruction[];
  /** Set when the instruction needs a decision and must stay at the head of the queue. */
  readonly needs: NewDecision | null;
  /**
   * The new value of `ResolutionContext.lastMoved` (CR 400.7j), when this instruction changes it:
   * a move effect starting sets it empty, and each move adds the object it produced.
   */
  readonly lastMoved?: readonly ObjectId[];
  /** The new value of `ResolutionContext.lastMovedFrom` (CR 608.2h) when `lastMoved` is set: the old ids of what moved. Absent means none, so a move effect starting resets it with `lastMoved`. */
  readonly lastMovedFrom?: readonly ObjectId[];
  /** The tokens made so far by this resolution, which become `ResolutionContext.createdTokens` (CR 111.2, 400.7j). */
  readonly createdTokens?: readonly ObjectId[];
  /** The total mana paid to a `payTogether` once the last player has paid, which becomes `ResolutionContext.definedX`. */
  readonly definedX?: number;
  /** The cards discarded so far this resolution are forgotten: "that many cards" of a choice faced now counts its own discard only (CR 701.55c). */
  readonly forgetDiscarded?: true;
  /** The cards a `mill` instruction milled, which become `ResolutionContext.milledCards` (CR 701.17a). */
  readonly milledCards?: readonly ObjectId[];
  /** Every card a `revealUntil` instruction revealed, added to `ResolutionContext.revealedCards` for `bottomRevealed` (CR 701.20a). */
  readonly revealedCards?: readonly ObjectId[];
  /** How much life players lost in this instruction, added to `ResolutionContext.lifeLost` (D-120). */
  readonly lifeLost?: number;
  /** What this instruction did, added to `ResolutionContext.thisWay` for the `thisWay` amounts (D-131). */
  readonly thisWay?: ThisWayCounts;
  /** The ids of the permanents this instruction sacrificed, added to `ResolutionContext.sacrificed` for `sacrificed` (D-177). */
  readonly sacrificed?: readonly ObjectId[];
  /** The tally of a vote this instruction finished, which becomes `ResolutionContext.votes` for the amount `votesFor` (D-194). */
  readonly votes?: Readonly<Record<string, number>>;
  /** Who voted for what in a vote this instruction finished, which becomes `ResolutionContext.voteCast` (CR 701.38a). */
  readonly voteCast?: readonly VoteCast[];
  /** The numbers a `secretNumbers` revealed, which become `ResolutionContext.secretNumbers`. */
  readonly secretNumbers?: readonly SecretNumber[];
  /** How much this instruction did, added to `ResolutionContext.performed` for `didPrevious` and `reflexive` (D-135). */
  readonly performed?: number;
  /** The number picked at random by this instruction, which becomes `ResolutionContext.chosenNumber` ("Choose 1, 2, or 3 at random"). */
  readonly chosenNumber?: number;
  /** The result of a die this instruction rolled, which becomes `ResolutionContext.dieResult` (D-271). */
  readonly dieResult?: number;
  /** The results of the dice of a roll of several dice this instruction made, which become `ResolutionContext.diceResults` (CR 706.1). */
  readonly diceResults?: readonly number[];
  /** The result of two dice that the controller did not choose, which becomes `ResolutionContext.otherDieResult` (CR 706.3). */
  readonly otherDieResult?: number;
  /** Whether the controller won the clash this instruction finished, which becomes `ResolutionContext.clashWon` (CR 701.30d). */
  readonly clashWon?: boolean;
  /** The opponent of that clash, which becomes `ResolutionContext.clashOpponent`. */
  readonly clashOpponent?: SeatId;
  /** Whether the controller won the coin flip this instruction made, which becomes `ResolutionContext.coinFlipWon` (CR 705.2). */
  readonly coinFlipWon?: boolean;
  /** The `repeatable` effect this instruction began, which becomes `ResolutionContext.repeatEffect`. */
  readonly repeatEffect?: Effect;
  /** The coin flips of the resolution after this instruction, which becomes `ResolutionContext.coinTally`. */
  readonly coinTally?: CoinTally;
  /** Set by a `may` effect as it comes up: `ResolutionContext.performed` starts again at 0 (D-135). */
  readonly resetPerformed?: true;
}

export function done(
  state: GameState,
  events: readonly GameEvent[] = [],
  front: readonly Instruction[] = [],
): StepOutcome {
  return { state, events, front, needs: null };
}
