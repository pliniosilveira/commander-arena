/**
 * "Each player secretly chooses a number 0 or greater, then all players reveal those numbers simultaneously" (Wheel of Misfortune; CR 608.2c-d, 101.4): each player still in the game is
 * asked in APNAP order (a `chooseX` decision of purpose `chooseNumber` marked `secret`), no event names a number until all have chosen, then every number is shown at once and kept
 * for the rest of the resolution (the amount `highestSecretNumber`, the selector `eachPlayerByNumber`). `determinize.ts` hides the numbers of the other seats. "0 or greater" has no
 * top: the question stops at `SECRET_NUMBER_CAP` (more than any life total here), so that the players' agents and screens can list it.
 */
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { apnapOrder } from './select';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

export const SECRET_NUMBER_CAP = 1000;

type SecretNumbers = Extract<Instruction, { kind: 'secretNumbers' }>;

/** The first instruction: the players who will be asked. */
export function secretNumbersInstruction(state: GameState): SecretNumbers {
  const living = state.seats.filter((s) => !s.hasLost).map((s) => s.id);
  return { kind: 'secretNumbers', seats: apnapOrder(state, living), chosen: [], amount: null };
}

export function runSecretNumbers(
  state: GameState,
  res: ResolutionContext,
  ins: SecretNumbers,
): StepOutcome {
  const [seat, ...later] = ins.seats;
  if (ins.amount !== null && seat !== undefined) {
    const chosen = [...ins.chosen, { seat, value: ins.amount }];
    return done(state, [], [{ ...ins, seats: later, chosen, amount: null }]);
  }
  // CR 800.4: a player who left since is not asked.
  if (seat !== undefined && getSeat(state, seat).hasLost) {
    return done(state, [], [{ ...ins, seats: later }]);
  }
  if (seat !== undefined) {
    const info = sourceInfo(state, res.source);
    const most = Math.max(SECRET_NUMBER_CAP, ...state.seats.map((s) => s.life + 1));
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseX',
        seat,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'chooseNumber',
        secret: true,
        min: 0,
        max: most,
        perX: { mana: 0, life: 0 },
      },
    };
  }
  const events: GameEvent[] = ins.chosen.map((c) => ({
    kind: 'optionChosen',
    seat: c.seat,
    source: res.object,
    purpose: 'secretNumber',
    option: String(c.value),
  }));
  return { ...done(state, events), secretNumbers: ins.chosen };
}
