/**
 * "[A player] faces a villainous choice — [option A], or [option B]" (CR 701.55): the facing player chooses one of the two, then all actions in it are performed (CR 701.55a),
 * whether or not it can be (CR 701.55b). Several players are done one at a time, in APNAP order (CR 701.55d), and a player faces the choice once more for each
 * "faces that choice an additional time" (CR 701.55c). The choice itself is a `chooseOne` asked of the facing player, with "that player" set to them.
 */
import type { Effect } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction } from '../state/types';
import { controllerOf } from './control';
import { apnapOrder, resolveObjects, resolvePlayers, type SelectContext } from './select';
import { extraVillainousChoices } from './statics';
import { done, type StepOutcome } from './step-outcome';

type FaceInstruction = Extract<Instruction, { kind: 'villainFace' }>;

/** The effect: one `villainFace` instruction for each player (or object's controller) that faces the choice, in APNAP order. */
export function runVillainousChoice(
  state: GameState,
  effect: Extract<Effect, { kind: 'villainousChoice' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const alive = (seat: SeatId) => !getSeat(state, seat).hasLost;
  let faced: FaceInstruction[];
  if (effect.forEach !== undefined) {
    const entries = resolveObjects(state, effect.forEach, ctx, targets).flatMap((id) => {
      const obj = state.objects[id];
      return obj === undefined ? [] : [{ id, seat: controllerOf(state, obj) }];
    });
    const order = apnapOrder(
      state,
      entries.map((e) => e.seat),
    );
    faced = order.filter(alive).flatMap((seat) =>
      entries
        .filter((e) => e.seat === seat)
        .map((e) => ({
          kind: 'villainFace' as const,
          seat,
          options: effect.options,
          moved: [e.id],
        })),
    );
  } else {
    const players =
      effect.players === undefined ? [] : resolvePlayers(state, effect.players, ctx, targets);
    faced = apnapOrder(state, players)
      .filter(alive)
      .map((seat) => ({ kind: 'villainFace' as const, seat, options: effect.options }));
  }
  return done(state, [], faced);
}

/** As a player's turn to face the choice comes up: the choices, one for each time they face it (CR 701.55c, read now, so a source that left adds nothing). */
export function runVillainFace(state: GameState, instruction: FaceInstruction): StepOutcome {
  const { seat, options, moved } = instruction;
  if (getSeat(state, seat).hasLost) return done(state);
  const times = 1 + extraVillainousChoices(state, seat);
  const faced = done(
    state,
    [],
    Array.from({ length: times }).flatMap((): Instruction[] => [
      { kind: 'choosePlayer', among: 'opponent', chosen: seat },
      {
        kind: 'chooseOne',
        options,
        chooser: seat,
        villainous: true,
        ...(moved === undefined ? {} : { moved }),
        chosen: null,
      },
    ]),
  );
  return { ...faced, forgetDiscarded: true };
}
