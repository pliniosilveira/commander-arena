/**
 * Join forces: "Starting with you, each player may pay any amount of mana. [Effect] ... where X is the total amount of mana paid this way." (Minds Aglow, Shared Trauma;
 * an ability word, CR 207.2c). The `payTogether` effect runs as an instruction in the stages the players' answers make: each player in turn order from the controller
 * is asked how much generic mana to pay (a `chooseX` decision of purpose 'payAnyAmount', from 0 to what they could pay now; nobody is asked who could pay none,
 * CR 118.3) and then pays it as any "you may pay" cost is paid (`rules/pay-unless.ts`: mana abilities may be activated, CR 605.3a; `cancel` means paying nothing).
 * When nobody is left to ask, the effect runs once with the total as its X (CR 608.2c). A player who has left the game is skipped (CR 800.4a).
 */
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { maxPayable } from './pay-amount';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type PayTogether = Extract<Instruction, { kind: 'payTogether' }>;

export function runPayTogether(
  state: GameState,
  res: ResolutionContext,
  ins: PayTogether,
): StepOutcome {
  const [seat, ...rest] = ins.payers;
  if (seat === undefined) {
    // Everyone has paid: the X of what follows is the total.
    return {
      ...done(state, [], [{ kind: 'effect', effect: ins.effect.after }]),
      definedX: ins.total,
    };
  }
  const next: PayTogether = { ...ins, payers: rest, amount: null };
  if (getSeat(state, seat).hasLost) return done(state, [], [next]);
  if (ins.amount === null) {
    const max = maxPayable(state, seat, ['1']);
    if (max === 0) return done(state, [], [next]);
    const info = sourceInfo(state, res.source);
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
        purpose: 'payAnyAmount',
        sharedBy: res.controller,
        min: 0,
        max,
        perX: { mana: 0, life: 0 },
        cost: [{ kind: 'mana', symbols: ['1'] }],
      },
    };
  }
  if (ins.amount <= 0) return done(state, [], [next]);
  return done(
    state,
    [],
    [
      {
        kind: 'unlessPays',
        seat,
        cost: [{ kind: 'mana', symbols: Array.from({ length: ins.amount }, () => '1') }],
        stage: 'pay',
        effect: ins.effect.after,
        optional: false,
        ifPaid: true,
        whenPaid: [{ ...next, total: ins.total + ins.amount }],
        otherwise: [next],
      },
    ],
  );
}
