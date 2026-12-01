/**
 * The board print of the turn planner (issue 624, phase 3): a short string built from the agent's own view
 * only, so it never depends on a hidden card. A plan step records the print the agent's view showed just
 * before it on the sample; at the real decision the print of the real view is compared with it, and the step
 * is taken only when they are equal: nothing the plan relied on has changed.
 *
 * What goes in: the turn, the step, the active seat, whether the stack is empty, the agent's own hand (object
 * ids), every permanent on the battlefield (id, tapped, power and toughness, damage, counters, controller),
 * the combat (attackers, their targets, their blockers), each seat's life, poison and commander damage, the exile
 * (object ids) and the top card of the agent's library when it sees it. Exile and the library top are in because a
 * card there may become playable ("exile the top card of your library; you may play it this turn"): without them a
 * plan made before such a card appeared was followed past it, and in the AI pilot games the agent passed its main
 * phase with no land played while a Mountain it could play sat in exile.
 * The agent's own objects have the same ids on the sample and in the real game, because a sample only deals
 * again what the agent cannot see.
 */
import type { GameView } from '@commander-arena/engine';

export type BoardPrint = string;

const counterText = (counters: Readonly<Record<string, number>>): string =>
  Object.keys(counters)
    .sort()
    .map((k) => `${k}${counters[k]}`)
    .join('.');

export function boardPrint(view: GameView): BoardPrint {
  const me = view.seats.find((s) => s.id === view.viewer);
  const hand = (me?.hand ?? []).map((o) => o.id).sort();
  const field = view.battlefield
    .map(
      (o) =>
        `${o.id}:${o.controller}${o.tapped ? 't' : ''}:${o.power ?? '-'}/${o.toughness ?? '-'}:${o.damage}:${counterText(o.counters)}`,
    )
    .sort();
  const combat =
    view.combat === null
      ? '-'
      : view.combat.attackers
          .map(
            (a) => `${a.object}>${JSON.stringify(a.target)}<${[...a.blockedBy].sort().join('+')}`,
          )
          .sort()
          .join(',');
  const seats = view.seats.map((s) => `${s.id}:${s.life}:${s.poison}:${s.hasLost ? 'x' : ''}`);
  const exile = view.exile.map((o) => o.id).sort();
  const top = me?.libraryTop?.id ?? '-';
  const damage = Object.keys(view.commanderDamage)
    .sort()
    .map((k) => `${k}=${view.commanderDamage[k]}`);
  return [
    `${view.turn}/${view.activeSeat}/${view.step}/${view.stack.length === 0 ? 'empty' : 'stack'}`,
    hand.join(','),
    field.join(','),
    combat,
    seats.join(','),
    damage.join(','),
    exile.join(','),
    top,
  ].join('|');
}
