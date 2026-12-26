/**
 * "Secretly choose a number between 1 and 5 that hasn't been chosen. If you do, an opponent guesses which number you chose, then you reveal the number you chose." (The Toymaker's
 * Trap; CR 608.2c-d). The controller chooses (purpose `secretNumber`), then which opponent guesses (`chooseOpponent`, when more than one is left), who guesses (`numberGuess`); the
 * number is revealed and joins `GameObject.numbersChosen` (a new object has none, CR 400.7). A wrong guess costs the guesser life equal to the number guessed and the controller draws;
 * a right one sacrifices the permanent. The number is on the instruction until then: `determinize.ts` hides it from the other seats and no event names it early.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf, patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { opponentOf } from './choose-opponent';
import { controllerOf } from './control';
import { loseLifeOf } from './effect-support';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

export type SecretNumberInstruction = Extract<Instruction, { kind: 'secretNumberGuess' }>;

/** The numbers from `min` to `max` that the permanent `source` has not had chosen, as it is or as it last was (CR 113.7a). */
export function numbersLeft(
  state: GameState,
  source: ObjectId | null,
  min: number,
  max: number,
): number[] {
  const obj = source === null ? undefined : (state.objects[source] ?? state.lki[source]?.object);
  const used = obj?.numbersChosen ?? [];
  return Array.from({ length: max - min + 1 }, (_, i) => min + i).filter((n) => !used.includes(n));
}

function ask(
  state: GameState,
  res: ResolutionContext,
  seat: SeatId,
  purpose: 'secretNumber' | 'numberGuess',
  numbers: readonly number[],
): StepOutcome {
  const info = sourceInfo(state, res.source);
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'chooseOption',
      seat,
      purpose,
      options: numbers.map(String),
      source: res.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
    },
  };
}

export function runSecretNumberGuess(
  state: GameState,
  res: ResolutionContext,
  ins: SecretNumberInstruction,
): StepOutcome {
  if (ins.secret === null) {
    const left = numbersLeft(state, res.source, ins.min, ins.max);
    // With every number chosen already there is none to choose, so nothing follows ("If you do").
    return left.length === 0 ? done(state) : ask(state, res, res.controller, 'secretNumber', left);
  }
  if (ins.guesser === null) {
    const opponents = opponentsOf(state, res.controller);
    if (opponents.length > 1 && res.chosenOpponent === undefined) {
      return done(state, [], [{ kind: 'chooseOpponent', seat: res.controller, chosen: null }, ins]);
    }
    const guesser = opponentOf(state, res);
    if (guesser === undefined) return done(state);
    return { ...done(state), front: [{ ...ins, guesser }] };
  }
  if (ins.guess === null) {
    const all = Array.from({ length: ins.max - ins.min + 1 }, (_, i) => ins.min + i);
    return ask(state, res, ins.guesser, 'numberGuess', all);
  }
  return reveal(state, res, ins.secret, ins.guesser, ins.guess);
}

function reveal(
  state: GameState,
  res: ResolutionContext,
  secret: number,
  guesser: SeatId,
  guess: number,
): StepOutcome {
  const obj = res.source === null ? undefined : state.objects[res.source];
  const live = obj !== undefined && obj.zone === 'battlefield' ? obj : undefined;
  let next =
    live === undefined
      ? state
      : patchObject(state, live.id, { numbersChosen: [...(live.numbersChosen ?? []), secret] });
  const events: GameEvent[] = [
    {
      kind: 'optionChosen',
      seat: res.controller,
      source: res.object,
      purpose: 'secretNumber',
      option: String(secret),
    },
  ];
  if (guess === secret) {
    // CR 701.21a: a permanent can be sacrificed only by its controller.
    const sacrifice: Instruction[] =
      live !== undefined && controllerOf(next, live) === res.controller
        ? [{ kind: 'sacrifice', object: live.id, seat: res.controller }]
        : [];
    return done(next, events, sacrifice);
  }
  if (!getSeat(next, guesser).hasLost) {
    const lost = loseLifeOf(next, guesser, guess);
    next = lost.state;
    events.push(...lost.events);
  }
  return done(next, events, [
    { kind: 'draw', seat: res.controller, count: 1, commanderChoice: null },
  ]);
}
