/**
 * CasualAgent's answer to "As this creature enters, choose left or right" (`purpose` 'direction', Pramikon, Sky Rampart, CR 614.12a, 101.4, 803.1a, 803.1b): the chosen direction
 * decides which one opponent each player may attack, so the agent picks the direction whose nearest opponent still in the game, from its own seat, has the least life: the one
 * its attacks may then finish. Left is the next seat clockwise, right the one before; ties go to the option listed first. Deterministic; only what the view shows is read.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

/** The nearest seat still in the game from `seat`, one step at a time by `step` (+1 left, -1 right), or null when no other is left. */
export function nearestSeat(view: GameView, seat: number, step: 1 | -1): number | null {
  const n = view.seats.length;
  for (let i = 1; i < n; i += 1) {
    const id = (((seat + step * i) % n) + n) % n;
    if (view.seats[id]?.hasLost === false) return id;
  }
  return null;
}

export function chooseDirection(view: GameView, d: ChooseOptionDecision): Action {
  let best: string | undefined;
  let bestLife = Number.POSITIVE_INFINITY;
  for (const option of d.options) {
    const seat = nearestSeat(view, d.seat, option === 'left' ? 1 : -1);
    const life = seat === null ? Number.POSITIVE_INFINITY : (view.seats[seat]?.life ?? 0);
    if (best === undefined || life < bestLife) {
      best = option;
      bestLife = life;
    }
  }
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}
