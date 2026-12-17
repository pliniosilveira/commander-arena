/**
 * "For each {B} in a cost, you may pay 2 life rather than pay that mana." (K'rrik, Son of Yawgmoth; CR 107.4f, 118.3): the engine lists a spell the agent cannot pay with mana as castable
 * when the life covers its {B} symbols, and `payAuto` then pays the life (never down to 0). Paying life is a last resort of the agent, as for a shock land (`PAY_LIFE_ABOVE`): a spell
 * its untapped permanents cannot pay without the life is not cast when the life left, after 2 for each such symbol, would be at or below `PAY_LIFE_ABOVE`; a spell they pay by themselves,
 * where the engine pays no life, is never held back. The permission is read from the text of a permanent the agent controls, as the other estimates of the agent are.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { PAY_LIFE_ABOVE } from './casual-permanents';
import { ownLife } from './casual-view';
import { canPayAll, ownUnits } from './heuristic-mana';

const PERMISSION =
  /For each \{([WUBRG])\} in a cost, you may pay 2 life rather than pay that mana/gi;

/** The colors whose symbols the agent may pay with 2 life each, from the permanents it controls. */
function lifeColors(view: GameView): ReadonlySet<string> {
  const colors = new Set<string>();
  for (const o of view.battlefield) {
    if (o.controller !== view.viewer) continue;
    for (const m of o.oracleText.matchAll(PERMISSION)) colors.add((m[1] ?? '').toUpperCase());
  }
  return colors;
}

/** Whether the life a cast of `spell` could pay for its colored symbols is life the agent can spare (true when it pays none). */
export function lifeForManaWorthIt(view: GameView, spell: ObjectView): boolean {
  const colors = lifeColors(view);
  if (colors.size === 0) return true;
  const cost = spell.castCost ?? spell.manaCost ?? [];
  const symbols = cost.filter((s) => colors.has(s.replace(/[{}]/g, ''))).length;
  if (symbols === 0 || canPayAll([cost], ownUnits(view))) return true;
  return ownLife(view) - 2 * symbols > PAY_LIFE_ABOVE;
}
