/**
 * "Exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process until you put a card into your
 * hand or you exile two cards with the same name, whichever comes first." (CR 701.13 Exile, 608.2c, 608.2d, 201.2; Tainted Pact): the `exileTopOrTake` effect. The controller exiles the top
 * card of their library, face up. A card with the name of one already exiled this way ends the effect and stays in exile. Otherwise the controller is asked (`confirmOptional` of purpose
 * `takeExiled`) whether to put it into their hand: yes ends the effect, no exiles the next card. An empty library ends it (nothing is drawn, so nobody loses). The instruction carries the
 * names exiled so far and the card asked about, so the loop is in the state like every other question of a resolution.
 */
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';
import { moveObject } from './zones';

type ExileOrTake = Extract<Instruction, { kind: 'exileTopOrTake' }>;

export function runExileTopOrTake(
  state: GameState,
  res: ResolutionContext,
  instruction: ExileOrTake,
): StepOutcome {
  const { card, answer, names } = instruction;
  if (card !== null) {
    if (answer === null) {
      const info = sourceInfo(state, res.source);
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'confirmOptional',
          purpose: 'takeExiled',
          seat: res.controller,
          source: res.object,
          sourceName: info?.name ?? '',
          sourceOracleText: info?.oracleText ?? '',
          subject: card,
        },
      };
    }
    if (answer) {
      return state.objects[card]?.zone === 'exile'
        ? { ...done(state), front: moveInstructions([card], 'hand', 'top', false, undefined) }
        : done(state);
    }
  }
  const top = getSeat(state, res.controller).library[0];
  const obj = top === undefined ? undefined : state.objects[top];
  if (top === undefined || obj === undefined) return done(state);
  // CR 201.2: the name is read where the card is, before it moves.
  const name = derive(state, obj).name;
  const moved = moveObject(state, { object: top, to: 'exile' });
  if (moved.kind !== 'done' || moved.newObject === null) return done(state);
  const events: readonly GameEvent[] = moved.events;
  if (name !== '' && names.includes(name)) return done(moved.state, events);
  return done(moved.state, events, [
    { kind: 'exileTopOrTake', names: [...names, name], card: moved.newObject, answer: null },
  ]);
}
