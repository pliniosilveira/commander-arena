/**
 * CasualAgent and Splice onto Arcane (CR 702.47a, 601.2b): the `chooseCards` of purpose `splice` that asks which cards of the hand to reveal and splice onto the Arcane spell being cast.
 *
 * Every card spliced costs its splice cost for the spell's text, so the agent splices a card only when what the card does is worth more than mana: any text that is not only "Add ..." mana
 * (draw, life, damage...). A card whose text is only mana (Desperate Ritual) is never spliced: the mana it adds comes while the spell resolves, in the same step, and is lost at its end
 * unless something else is cast with it, which this agent does not plan, so paying its splice cost for it only loses mana. Among the sets the engine lists as payable (`payableSets`) the
 * agent takes the one with the most cards that do something besides mana, the larger set on a tie; the cards stay in the order of the set, which is the order of the hand.
 */
import type { Action, ChooseCardsDecision, GameView, ObjectId } from '@commander-arena/engine';
import { findObject } from './casual-view';

/** One line of the rules text that only adds mana: "Add {R}{R}{R}." */
const ADDS_MANA = /^add (\{[wubrgc]\})+\.?$/i;

/** Whether the rules text of a card with splice only adds mana: every line but the splice line (and its reminder text) is such a line. */
export function splicesOnlyMana(oracleText: string): boolean {
  const lines = oracleText
    .replace(/\([^)]*\)/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !/^splice\b/i.test(line));
  return lines.length > 0 && lines.every((line) => ADDS_MANA.test(line));
}

/** The cards to splice onto the spell being cast, or none. */
export function chooseSplice(view: GameView, d: ChooseCardsDecision): Action {
  let best: { readonly set: readonly ObjectId[]; readonly useful: number } | null = null;
  for (const set of d.payableSets ?? []) {
    const useful = set.filter((id) => {
      const o = findObject(view, id);
      return o !== undefined && !splicesOnlyMana(o.oracleText);
    }).length;
    if (useful === 0) continue;
    if (
      best === null ||
      useful > best.useful ||
      (useful === best.useful && set.length > best.set.length)
    ) {
      best = { set, useful };
    }
  }
  return { kind: 'chooseCards', objects: best === null ? [] : [...best.set] };
}
