/**
 * CasualAgent's answers for Order of Succession ("each player chooses a creature controlled by the next player in that direction", CR 101.4, 613.1b): the direction whose next
 * player has the most valuable creature, and then the most valuable creature it may choose, which it gains. Deterministic; only what the view shows is read.
 */
import type {
  Action,
  ChooseOptionDecision,
  ChoosePermanentDecision,
  GameView,
} from '@commander-arena/engine';
import { nearestSeat } from './casual-direction';
import { permanentValue } from './casual-permanents';

const SUCCESSION =
  /each player chooses a creature controlled by the next player in that direction/i;

/** The direction of the offered two whose next player has the best creature, or null when the choice is another one. */
export function chooseSuccessionDirection(view: GameView, d: ChooseOptionDecision): Action | null {
  if (!SUCCESSION.test(d.sourceOracleText)) return null;
  let best: string | undefined;
  let bestValue = Number.NEGATIVE_INFINITY;
  for (const option of d.options) {
    const seat = nearestSeat(view, d.seat, option === 'left' ? 1 : -1);
    const values = view.battlefield
      .filter((o) => o.controller === seat && o.types.includes('creature'))
      .map((o) => permanentValue(view, o));
    const value = Math.max(0, ...values);
    if (value > bestValue) {
      best = option;
      bestValue = value;
    }
  }
  return best === undefined ? null : { kind: 'chooseOption', option: best };
}

/** The most valuable creature it may choose (it gains control of it), or null when the decision is not of this spell. */
export function chooseSuccessionCreature(
  view: GameView,
  d: ChoosePermanentDecision,
): Action | null {
  const spell = view.stack.find((o) => o.id === d.source);
  if (spell === undefined || !SUCCESSION.test(spell.oracleText)) return null;
  const [best] = d.legal
    .flatMap((id) => {
      const o = view.battlefield.find((c) => c.id === id);
      return o === undefined ? [] : [{ id, value: permanentValue(view, o) }];
    })
    .sort((a, b) => b.value - a.value);
  return best === undefined ? null : { kind: 'choosePermanents', objects: [best.id] };
}
