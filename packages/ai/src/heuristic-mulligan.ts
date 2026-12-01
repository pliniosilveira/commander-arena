/**
 * The mulligan of the HeuristicAgent (M7c, SPEC 9, D-163). The decision always shows seven cards
 * (CR 103.5, London mulligan: draw seven, then put the mulligan count on the bottom); `bottomCount` is how
 * many would go if the hand is kept now. The hand is KEPT when it has `mulligan.minLands` to
 * `mulligan.maxLands` lands (2 to 5 by default, `weights.ts`) and, while no mulligan
 * has been taken, at least one spell it can cast by the curve: a nonland card whose mana value is at most
 * the lands in hand plus one (a land still to be drawn), and at least `mulligan.minSources` mana sources (3 by
 * default): its lands and its cheap ramp, a card of mana value 2 or less that makes mana ("{T}: Add", a rock or a mana
 * creature) or puts a land onto the battlefield or into the hand ("Search your library for a basic land card"). A
 * Commander deck of 99 cards with no ramp to cast its 4- to 8-drops is stuck on two lands too often to keep them: the AI
 * pilot games kept two lands, one entering tapped and one making only colourless, with a 2-drop beside a 4, a 5 and an 8,
 * and missed four land drops. After a mulligan the hand needs only its lands. Otherwise it is sent back while that is allowed and
 * the hand that follows would keep at least `minKeep` cards; at that size (and when `canMulligan` is
 * false) it is always kept. The free first mulligan (a game setting) changes `bottomCount`, not this
 * rule: a hand that is kept after a free mulligan is judged like any other.
 */
import type { Action, GameView, MulliganDecision, ObjectView } from '@commander-arena/engine';
import { findObject, isLand, manaValueOf, withoutReminder } from './casual-view';
import { unitsOf } from './heuristic-mana';
import type { Reason } from './reasons';
import type { AgentWeights } from './weights';

/** "Search your library for a basic land card, put it onto the battlefield" or "... into your hand": a spell that finds a land. */
const FINDS_LAND =
  /search your library for (?:a|an|up to \w+) (?:basic )?(?:land|forest|island|swamp|mountain|plains)/i;

/** A card of mana value 2 or less that makes mana or finds a land: a mana source of an opening hand (see the module comment). */
export function isCheapRamp(o: ObjectView): boolean {
  if (isLand(o) || manaValueOf(o) > 2) return false;
  return (
    unitsOf({ ...o, tapped: false, summoningSick: false }).length > 0 ||
    FINDS_LAND.test(withoutReminder(o.oracleText))
  );
}

export function chooseHeuristicMulligan(
  view: GameView,
  d: MulliganDecision,
  minKeep: number,
  weights: AgentWeights,
): { action: Action; reason: Reason } {
  const w = weights.mulligan;
  const cards = d.hand.flatMap((id) => findObject(view, id) ?? []);
  const lands = cards.filter(isLand).length;
  const spells = cards.filter((o) => !isLand(o));
  const castable = spells.some((o) => manaValueOf(o) <= lands + 1);
  const sources = lands + spells.filter(isCheapRamp).length;
  const playable = castable && sources >= w.minSources;
  const keepable = lands >= w.minLands && lands <= w.maxLands && (d.bottomCount > 0 || playable);
  const keptAfterMulligan = d.hand.length - d.bottomCount - 1;
  if (!keepable && d.canMulligan && keptAfterMulligan >= minKeep) {
    return { action: { kind: 'takeMulligan' }, reason: 'mulligan' };
  }
  return { action: { kind: 'keepHand' }, reason: 'keep' };
}
