/**
 * CasualAgent's answer to "As this creature enters, choose two players" (`purpose` 'twoPlayers', Sower of Discord, CR 614.12a, 607.2d): each option is a pair of different players
 * (`seat:<a>+seat:<b>`). When the permanent makes the other chosen player lose life as one is dealt damage (its text says "loses that much life"), damage dealt to one chosen player makes the other lose as much life, so the agent picks two opponents when there are two, the pair with the least life
 * together (the pair it is closest to finishing), ties to the first listed; with a single opponent the only pair holds itself.
 *
 * Deterministic, no randomness; only the life totals the view shows are read.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

/** The two seats of an option `seat:<a>+seat:<b>`, or null for another answer. */
function seatsOf(option: string): readonly [number, number] | null {
  const m = /^seat:(\d+)\+seat:(\d+)$/u.exec(option);
  return m?.[1] === undefined || m[2] === undefined ? null : [Number(m[1]), Number(m[2])];
}

/** Whether the entering permanent drains the other chosen player as one is dealt damage (Sower of Discord), read from the text the decision carries. */
export const drainsOtherChosenPlayer = (d: ChooseOptionDecision): boolean =>
  /\bloses? that much life\b/iu.test(d.sourceOracleText ?? '');

export function chooseTwoPlayers(view: GameView, d: ChooseOptionDecision): Action {
  const lifeOf = (seat: number): number => view.seats.find((s) => s.id === seat)?.life ?? 0;
  let best: { option: string; own: boolean; life: number } | null = null;
  for (const option of d.options) {
    const seats = seatsOf(option);
    if (seats === null) continue;
    const own = seats.includes(d.seat);
    const life = lifeOf(seats[0]) + lifeOf(seats[1]);
    if (best === null || (best.own && !own) || (best.own === own && life < best.life)) {
      best = { option, own, life };
    }
  }
  const option = best?.option ?? d.options[0];
  if (option === undefined) throw new Error('a choice of two players with no options');
  return { kind: 'chooseOption', option };
}
