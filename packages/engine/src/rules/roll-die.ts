/**
 * Rolling a die (CR 706, D-271). The result is a draw of the seeded generator of the game state (SPEC 4.2: all randomness comes from there), so a replay
 * of the same actions from the same seed rolls the same numbers.
 */
import type { SeatId } from '../ids';
import { nextInt } from '../rng';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/**
 * CR 614.1a, 706.6 (Barbarian Class): how many replacements "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll" `seat`
 * has on the battlefield. Each applies once (CR 614.5) and adds one die to be ignored, so the player rolls that many dice more and ignores that many of the lowest rolls.
 */
function extraDiceFor(state: GameState, seat: SeatId): number {
  let extra = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (
        ability.kind === 'replacement' &&
        ability.replacement.kind === 'rollDiceExtraIgnoreLowest'
      ) {
        extra += 1;
      }
    }
  }
  return extra;
}

/**
 * CR 706.1, 706.1a, 706.2, 706.6: `seat` rolls `count` dice of `sides` sides as one roll. A die has `sides` equally likely outcomes numbered 1 to `sides`, so a natural result is
 * one uniform draw plus 1 (`nextInt` has no modulo bias). `modifier` (Danse Macabre: "roll a d20 and add the toughness ...", CR 706.2) is added to each natural result: `results` are the
 * results after the modification, which an ability reads as "the result"; the event keeps the natural result and the modifier.
 * The replacement effects of the roll (`rollDiceExtraIgnoreLowest`, CR 614.1a) roll more dice and ignore the lowest: an ignored roll is considered never to have happened (CR 706.6), so it
 * has no event and is not in `results`. Ties for the lowest are interchangeable (the dice are alike). The kept dice are in the order they were rolled. Then one `diceRolled` event says
 * that the player rolled `count` dice, which "whenever you roll one or more dice" reads (CR 603.2).
 */
export function rollDice(
  state: GameState,
  seat: SeatId,
  sides: number,
  count = 1,
  modifier = 0,
  ignoreLowest = 0,
): {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly results: readonly number[];
} {
  const extra = extraDiceFor(state, seat);
  let rng = state.rng;
  const naturals: number[] = [];
  for (let i = 0; i < count + extra; i += 1) {
    const [index, next] = nextInt(rng, sides);
    rng = next;
    naturals.push(index + 1);
  }
  // CR 706.6: ignore the `extra` lowest rolls (the earliest of equal ones, which cannot be told apart), and the `ignoreLowest` more the instruction itself says to ignore ("Roll two d20
  // and ignore the lower roll", Berserker's Frenzy: the rolls kept are the highest, `count` less `ignoreLowest` of them).
  const ignored = new Set<number>();
  const order = naturals
    .map((value, at) => ({ value, at }))
    .sort((a, b) => a.value - b.value || a.at - b.at);
  for (const { at } of order.slice(0, extra + ignoreLowest)) ignored.add(at);
  const kept = naturals.filter((_, at) => !ignored.has(at));
  const events: GameEvent[] = kept.map((natural) => ({
    kind: 'dieRolled',
    seat,
    sides,
    result: natural,
    ...(modifier === 0 ? {} : { modifier }),
  }));
  events.push({ kind: 'diceRolled', seat, count });
  return {
    state: { ...state, rng },
    events,
    results: kept.map((natural) => natural + modifier),
  };
}

/** One die (`rollDice` with a count of 1): `result` is the result of the die that counts. */
export function rollDie(
  state: GameState,
  seat: SeatId,
  sides: number,
  modifier = 0,
): { readonly state: GameState; readonly events: readonly GameEvent[]; readonly result: number } {
  const rolled = rollDice(state, seat, sides, 1, modifier);
  return { state: rolled.state, events: rolled.events, result: rolled.results[0] ?? 0 };
}
