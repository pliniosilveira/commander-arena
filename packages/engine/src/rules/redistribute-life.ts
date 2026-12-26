/**
 * "Redistribute any number of players' life totals." (Reverse the Sands, issue 226; CR 119.5, 119.7, 119.8, 701.12a): the `redistributeLifeTotals` effect, run as an
 * instruction. The totals of the players in the game are taken as they are as it starts. The controller of the effect goes through those players in turn order from
 * themself and chooses which of the totals left each receives (a `chooseOption` decision of purpose `redistributeLife`, the options `life:<total>`, equal totals
 * offered once); a player given their own total is one the effect does not change, so this covers every "any number of players". A total a player may not receive (more
 * than theirs for one who can't gain life, any other for one whose life total can't change) is not offered, and neither is one that would leave the players after them
 * with no way to take the rest. With one total to offer nothing is asked. When all are chosen, each player gains or loses the difference (CR 119.5).
 */
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf, turnOrderRank } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import type { OrderFlow } from './damage-order';
import { gainLifeOf, loseLifeOf } from './effect-support';
import { lifeLossIsLocked, lifeTotalIsLocked } from './player-lock';
import { cannotGainLife } from './player-protection';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

export type RedistributeLifeInstruction = Extract<Instruction, { kind: 'redistributeLife' }>;

/** The option a decision lists for a life total. */
export const lifeOption = (total: number): string => `life:${total}`;

/** The instruction the effect starts with: every player in the game, the controller first, and their totals as they are now. */
export function startRedistribute(
  state: GameState,
  controller: SeatId,
): RedistributeLifeInstruction {
  const others = opponentsOf(state, controller).sort(
    (a, b) => turnOrderRank(state, controller, a) - turnOrderRank(state, controller, b),
  );
  const order = [controller, ...others].filter((s) => !getSeat(state, s).hasLost);
  return {
    kind: 'redistributeLife',
    waiting: order,
    totals: order.map((s) => getSeat(state, s).life),
    pairs: [],
    chosen: null,
  };
}

/** Whether the player may end with that total (CR 119.7, 119.8). */
function mayReceive(state: GameState, seat: SeatId, total: number): boolean {
  const life = getSeat(state, seat).life;
  if (total > life && cannotGainLife(state, seat)) return false;
  if (total < life && lifeLossIsLocked(state, seat)) return false;
  return total === life || !lifeTotalIsLocked(state, seat);
}

/** Whether the players of `waiting` can each take a different one of `totals`. */
function canComplete(
  state: GameState,
  waiting: readonly SeatId[],
  totals: readonly number[],
): boolean {
  const [seat, ...rest] = waiting;
  if (seat === undefined) return true;
  return totals.some(
    (total, i) =>
      mayReceive(state, seat, total) &&
      canComplete(
        state,
        rest,
        totals.filter((_, j) => j !== i),
      ),
  );
}

/** The totals the first waiting player may be given, each value once, in the order they were taken. */
function offered(state: GameState, ins: RedistributeLifeInstruction): number[] {
  const [seat, ...rest] = ins.waiting;
  if (seat === undefined) return [];
  return [...new Set(ins.totals)].filter(
    (total) =>
      mayReceive(state, seat, total) && canComplete(state, rest, without(ins.totals, total)),
  );
}

const without = (totals: readonly number[], total: number): number[] => {
  const at = totals.indexOf(total);
  return totals.filter((_, i) => i !== at);
};

export function runRedistributeLife(
  state: GameState,
  res: ResolutionContext,
  ins: RedistributeLifeInstruction,
  flow: OrderFlow,
): StepOutcome {
  const [seat] = ins.waiting;
  if (seat === undefined) return apply(state, res, ins.pairs, flow);
  const totals = offered(state, ins);
  const take = (total: number, events: GameEvent[]): StepOutcome =>
    done(state, events, [
      {
        ...ins,
        waiting: ins.waiting.slice(1),
        totals: without(ins.totals, total),
        pairs: [...ins.pairs, [seat, total]],
        chosen: null,
      },
    ]);
  if (ins.chosen !== null) {
    const picked = totals.find((t) => lifeOption(t) === ins.chosen);
    // An answer that names no total on offer is not taken: the question is asked again.
    if (picked !== undefined) {
      return take(picked, [
        {
          kind: 'optionChosen',
          seat: res.controller,
          source: res.object,
          purpose: 'redistributeLife',
          option: lifeOption(picked),
        },
      ]);
    }
  }
  const [only] = totals;
  if (only !== undefined && totals.length === 1) return take(only, []);
  // No total at all can be taken (the players changed): nothing happens (CR 701.12a).
  if (totals.length === 0) return done(state);
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseOption',
      seat: res.controller,
      purpose: 'redistributeLife',
      options: totals.map(lifeOption),
      lifeFor: seat,
      source: res.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
    },
  };
}

/** CR 119.5: each player gains or loses the life that makes their total the one chosen for them. */
function apply(
  state: GameState,
  res: ResolutionContext,
  pairs: RedistributeLifeInstruction['pairs'],
  flow: OrderFlow,
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  for (const [seat, total] of pairs) {
    if (getSeat(next, seat).hasLost) continue;
    const delta = total - getSeat(next, seat).life;
    if (delta === 0) continue;
    const r =
      delta > 0 ? gainLifeOf(next, seat, delta, flow, res.source) : loseLifeOf(next, seat, -delta);
    if ('kind' in r && r.kind === 'asked') {
      return { state, events: [], front: [], needs: r.decision };
    }
    next = r.state;
    events.push(...r.events);
  }
  return done(next, events);
}
