/**
 * The kinds of card a player may be made to discard from a revealed hand (Duress, Thoughtseize, Inquisition of Kozilek, Kitesail Freebooter; CR 701.9, 701.20a, 608.2d): "a nonland card",
 * "a noncreature, nonland card", "a creature or planeswalker card". One table shared by the sentence grouping (`segment.ts`), the rule (`rules/effect/reveal-hand-discard.ts`) and the
 * lowering (`lower/reveal-hand-discard.ts`), so the three read the same phrases. A mana value limit, a name or a subtype is not in it: that wording is not read.
 */
import type { ObjectFilter } from '@commander-arena/engine';

/** The phrase after "You choose a(n)" and before " card from it", in lowercase, and the filter it names (the zone and the controller are added by the lowering). */
export const REVEAL_HAND_FILTERS: Readonly<Record<string, ObjectFilter>> = {
  '': {},
  nonland: { notTypes: ['land'] },
  noncreature: { notTypes: ['creature'] },
  'noncreature, nonland': { notTypes: ['creature', 'land'] },
  'nonlegendary, nonland': { notTypes: ['land'], notSupertypes: ['legendary'] },
  creature: { types: ['creature'] },
  artifact: { types: ['artifact'] },
  'nonbasic land': { types: ['land'], notSupertypes: ['basic'] },
  'creature or planeswalker': { anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }] },
  'artifact or creature': { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }] },
  'instant or sorcery': { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
};

/** The alternation of the phrases, longest first, for a regular expression. */
export const REVEAL_HAND_FILTER_SOURCE = Object.keys(REVEAL_HAND_FILTERS)
  .filter((k) => k !== '')
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/ /g, '\\s+'))
  .join('|');
