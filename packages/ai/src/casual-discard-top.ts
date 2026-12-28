/**
 * CasualAgent choice for "you may put it on top of your library instead" (Library of Leng, CR 614.1a, 701.9): a card put there is the next one drawn, so it is worth it for a card worth
 * drawing again. A card with madness is left to be exiled and cast, and lands are left to the graveyard once the lands in play cast the whole hand. When the effect discarding also
 * draws, nothing goes on top: it would only be drawn back instead of a new card. Uppermost is what is wanted first: a land while short of them, then the dearest spell in reach.
 */
import type { Action, ChooseCardsDecision, GameView } from '@commander-arena/engine';
import { hasMadness } from './casual-later';
import { findObject, isLand, manaValueOf } from './casual-view';
import { hasAllItsLands } from './spare-lands';

export function chooseDiscardToTop(view: GameView, d: ChooseCardsDecision): Action {
  const none: Action = { kind: 'chooseCards', objects: [] };
  const source = findObject(view, d.source);
  if (source !== undefined && /\bdraws?\b/i.test(source.oracleText)) return none;
  const reach =
    view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length + 1;
  const plenty = hasAllItsLands(view);
  const worth = d.legal.flatMap((id) => {
    const o = findObject(view, id);
    if (o === undefined || hasMadness(o) || (isLand(o) && plenty)) return [];
    const mv = manaValueOf(o);
    // Lands first, then the spells in reach (dearest first), then the others (cheapest first).
    return [{ id, rank: isLand(o) ? 1000 : mv <= reach ? 100 + mv : -mv }];
  });
  return { kind: 'chooseCards', objects: worth.sort((a, b) => b.rank - a.rank).map((c) => c.id) };
}
