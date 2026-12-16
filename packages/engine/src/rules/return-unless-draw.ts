/**
 * "For each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless its controller has you draw a card" (Decoy Gambit):
 * the `returnUnlessDraw` effect, run as one instruction in stages (CR 101.4, 608.2d, 121.2, 400.3).
 *
 * 1. The creatures the effect's targets named that are still legal as it resolves (CR 608.2b), each with the opponent who controls it now, in APNAP order (CR 101.4: the opponent whose
 *    turn it is first, otherwise the next opponent in turn order after the controller); an opponent with none is not in the list, so is never asked and cannot have the controller draw.
 * 2. Each of them in turn chooses "you draw a card" or the return of their creature (a `chooseOption` decision of purpose `returnUnlessDraw`, options `draw` and `return`), knowing what the
 *    players before chose (`punisher.earlier`). The answer is recorded on the instruction (rules/return-unless-draw-answer.ts).
 * 3. Once all have chosen the controller draws a card for each opponent who chose it, and after the draws the creatures of the opponents who did not are returned to their owners' hands at the
 *    same time (CR 608.2c, 400.3).
 */
import type { ObjectId, SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { moveInstructions, moving } from './effect-support';
import { apnapOrder } from './select';
import { recordTogether } from './simultaneous';
import { sourceInfo } from './source-info';
import type { StepOutcome } from './step-outcome';

export type ReturnUnlessDrawInstruction = Extract<Instruction, { kind: 'returnUnlessDraw' }>;

/** The option of an opponent who has the controller draw a card, and of one who lets the creature return. */
export const DRAW_OPTION = 'draw';
export const RETURN_OPTION = 'return';

/**
 * A fresh instruction for the creatures `ids` (the objects the effect's targets still legal name): the ones still on the battlefield under an opponent of the controller, one for each
 * opponent (a slot takes at most one target of each), in the order the opponents choose.
 */
export function newReturnUnlessDraw(
  state: GameState,
  res: ResolutionContext,
  ids: readonly ObjectId[],
): ReturnUnlessDrawInstruction {
  const found: { object: ObjectId; seat: SeatId }[] = [];
  for (const object of ids) {
    const obj = state.objects[object];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    const seat = controllerOf(state, obj);
    if (seat === res.controller || getSeat(state, seat).hasLost) continue;
    if (found.some((f) => f.seat === seat)) continue;
    found.push({ object, seat });
  }
  const order = apnapOrder(
    state,
    found.map((f) => f.seat),
  );
  const entries = order.flatMap((seat) => found.filter((f) => f.seat === seat));
  return { kind: 'returnUnlessDraw', entries, decisions: [] };
}

export function runReturnUnlessDraw(
  state: GameState,
  res: ResolutionContext,
  ins: ReturnUnlessDrawInstruction,
): StepOutcome {
  // Stage 2: the next opponent who has not chosen is asked.
  const next = ins.entries.find((e) => !ins.decisions.some((d) => d.seat === e.seat));
  if (next !== undefined) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: next.seat,
        purpose: 'returnUnlessDraw',
        options: [DRAW_OPTION, RETURN_OPTION],
        punisher: { object: next.object, earlier: ins.decisions },
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  // Stage 3: the draws first, then the returns together.
  const drawing = ins.decisions.filter((d) => d.draw).length;
  const returning = ins.entries
    .filter((e) => ins.decisions.find((d) => d.seat === e.seat)?.draw === false)
    .map((e) => e.object);
  const draws: Instruction[] =
    drawing > 0
      ? [{ kind: 'draw', seat: res.controller, count: drawing, commanderChoice: null }]
      : [];
  const together = recordTogether(
    state,
    moveInstructions(returning, 'hand').map(
      (m): Instruction => (m.kind === 'move' ? { ...m, countsToHand: true } : m),
    ),
  );
  return moving(together.state, [...draws, ...together.instructions]);
}
