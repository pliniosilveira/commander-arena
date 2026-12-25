/**
 * The two choices of the Draconic Domination cards that the general heuristics read the wrong way (issue 215): the color of "discards all cards of that color" (Crosis), which is about an
 * opponent's hand, and the permanent spared by "that hasn't been chosen this way" (Fortunate Few), where the least valuable of the other players' is the one to leave.
 */
import type {
  Action,
  ChooseOptionDecision,
  ChoosePermanentDecision,
  GameView,
} from '@commander-arena/engine';
import { permanentValue } from './casual-permanents';
import { findObject } from './casual-view';

const BOUNCES_COLOR =
  /return all permanents of the color of your choice to their owners['’] hands/i;
const DISCARDS_COLOR = /discards all cards of that color/i;
const SPARES_ONE = /hasn['’]t been chosen this way\. destroy all other nonland permanents/i;

/**
 * "Return all permanents of the color of your choice" (Wash Out): the color that takes the most from the opponents and the least from the agent (their permanents of the color less the
 * agent's); the first option when no color is ahead. Null for any other choice.
 */
export function chooseBouncedColor(view: GameView, d: ChooseOptionDecision): Action | null {
  if (d.purpose !== 'resolvingColor' || !BOUNCES_COLOR.test(d.sourceOracleText)) return null;
  const net = (color: string): number =>
    view.battlefield
      .filter((o) => (o.colors as readonly string[]).includes(color))
      .reduce((sum, o) => sum + (o.controller === view.viewer ? -1 : 1), 0);
  let best = d.options[0] ?? '';
  for (const option of d.options) {
    if (net(option) > net(best)) best = option;
  }
  return { kind: 'chooseOption', option: best };
}

/** The color most of the opponents' permanents, graveyards and commanders have; the first option when none has any. */
export function chooseDiscardColor(view: GameView, d: ChooseOptionDecision): Action | null {
  if (d.purpose !== 'resolvingColor' || !DISCARDS_COLOR.test(d.sourceOracleText)) return null;
  const theirs = [
    ...view.battlefield.filter((o) => o.controller !== view.viewer),
    ...view.seats
      .filter((s) => s.id !== view.viewer)
      .flatMap((s) => [...s.graveyard, ...s.command]),
  ];
  let best = d.options[0] ?? '';
  let count = 0;
  for (const option of d.options) {
    const n = theirs.filter((o) => (o.colors as readonly string[]).includes(option)).length;
    if (n > count) {
      best = option;
      count = n;
    }
  }
  return { kind: 'chooseOption', option: best };
}

/** The permanent to spare for Fortunate Few: the one worth least among those offered. Null for any other choice. */
export function chooseSparedUnchosen(view: GameView, d: ChoosePermanentDecision): Action | null {
  const text = view.stack.find((o) => o.id === d.source)?.oracleText ?? '';
  if (!SPARES_ONE.test(text)) return null;
  const [least] = d.legal
    .map((id) => {
      const o = findObject(view, id);
      return { id, value: o === undefined ? 0 : permanentValue(view, o) };
    })
    .sort((a, b) => a.value - b.value);
  return { kind: 'choosePermanents', objects: least === undefined ? [] : [least.id] };
}
