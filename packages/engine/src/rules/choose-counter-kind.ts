/**
 * "Choose a counter on a permanent you control", "choose a kind of counter on that creature" and "choose a kind of counter at random that this creature doesn't have on it from among ..."
 * (Aven Courier, Contractual Safeguard, Crystalline Giant; CR 122.1, 608.2d): the kind of counter is chosen as the effect resolves, by the controller (a `chooseOption` decision of purpose
 * `resolvingCounterKind`, options the kinds) or by the game's seeded generator, and kept for the rest of the resolution (`ResolutionContext.chosenCounterKind`). The `addCounters` after it with
 * `counterKind` `chosen` puts a counter of that kind (`bakeChosenKind`).
 */
import type { Effect } from '../ast/types';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { pickRandom } from './attack-random-opponent';
import { counterKindScope } from './counter-kinds';
import type { SelectContext } from './select';
import { resolveObjects } from './select';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type ChooseKind = Extract<Instruction, { kind: 'chooseCounterKind' }>;

/** Runs the instruction: the kind is picked here when nothing needs asking, otherwise the controller is asked. */
export function runChooseCounterKind(
  state: GameState,
  res: ResolutionContext,
  ins: ChooseKind,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  if (ins.chosen !== null) return done(state);
  const kinds = counterKindScope(state, ins.from, ctx, targets).kinds;
  const [only] = kinds;
  if (only === undefined) return { ...done(state), front: [{ ...ins, chosen: '' }] };
  if (ins.random) {
    // CR 608.2d (Crystalline Giant): "at random" is the seeded generator's pick, nobody is asked.
    const [picked, rng] = pickRandom(kinds, state.rng);
    return { ...done({ ...state, rng }), front: [{ ...ins, chosen: picked }] };
  }
  if (kinds.length === 1) return { ...done(state), front: [{ ...ins, chosen: only }] };
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseOption',
      seat: res.controller,
      purpose: 'resolvingCounterKind',
      options: kinds,
      source: res.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
    },
  };
}

/**
 * The `addCounters` that names the kind of `chooseCounterKind` ("put a counter of that kind on ..."), as the effect of the kind chosen: `counter` is the kind. With `ifLacking` the
 * objects that already have a counter of the kind are left out (Aven Courier). Null when no kind was chosen: nothing is put.
 */
export function bakeChosenKind(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'addCounters' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): Effect | null {
  const kind = res.chosenCounterKind ?? '';
  if (kind === '') return null;
  const { counterKind: _kind, ifLacking, ...rest } = effect;
  if (ifLacking !== true) return { ...rest, counter: kind };
  const ids = resolveObjects(state, effect.objects, ctx, targets).filter(
    (id) => (state.objects[id]?.counters[kind] ?? 0) === 0,
  );
  return { ...rest, objects: { kind: 'boundObjects', ids }, counter: kind };
}

/**
 * The `removeCounters` that names the kind of `chooseCounterKind` ("remove a counter from target nonland permanent": the player chooses the kind as it resolves, CR 122.1, 608.2d), as the
 * effect of the kind chosen: `counter` is the kind. Null when no kind was chosen (the permanent has no counter): nothing is removed.
 */
export function bakeChosenRemoval(
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'removeCounters' }>,
): Effect | null {
  const kind = res.chosenCounterKind ?? '';
  if (kind === '') return null;
  const { counterKind: _kind, ...rest } = effect;
  return { ...rest, counter: kind };
}
