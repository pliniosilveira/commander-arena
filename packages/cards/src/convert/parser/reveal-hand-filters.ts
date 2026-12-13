/**
 * The kinds of card a player may be made to discard from a revealed hand (Duress, Thoughtseize, Inquisition of Kozilek, Kitesail Freebooter; CR 701.9, 701.20a, 608.2d): "a nonland card",
 * "a noncreature, nonland card", "a creature or planeswalker card". One table shared by the sentence grouping (`segment.ts`), the rule (`rules/effect/reveal-hand-discard.ts`) and the
 * lowering (`lower/reveal-hand-discard.ts`, `lower/impulse-exile.ts`), so they read the same phrases, and the mana value limit that may come before or after "from it" ("with mana value 3 or less",
 * "with mana value X or less", "with mana value 4 or greater"). A name, a colour or a limit on both sides is not read.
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
  // CR 110.4: a permanent card is an artifact, creature, enchantment, land, planeswalker or battle card.
  'nonland permanent': {
    anyOf: ['artifact', 'creature', 'enchantment', 'planeswalker', 'battle'].map((t) => ({
      types: [t as 'artifact'],
    })),
  },
  'spirit or arcane': { anyOf: [{ subtypes: ['Spirit'] }, { subtypes: ['Arcane'] }] },
};

/** The alternation of the phrases, longest first, for a regular expression. */
export const REVEAL_HAND_FILTER_SOURCE = Object.keys(REVEAL_HAND_FILTERS)
  .filter((k) => k !== '')
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/ /g, '\\s+'))
  .join('|');

const MANA_VALUE_LIMIT = 'with mana value (\\d+|X) or (less|greater)';

/**
 * "You choose a nonland card from it with mana value 3 or less" and "You choose a nonland card with mana value X or less from it" (CR 608.2d, 202.3), without the closing period or "and exile".
 * Groups: 1 the kind, 2 and 3 a limit before "from it", 4 and 5 a limit after it. At most one of the two limits.
 */
export const REVEAL_HAND_CHOOSE_SOURCE = `you choose an? (?:(${REVEAL_HAND_FILTER_SOURCE})\\s+)?card(?:\\s+${MANA_VALUE_LIMIT})?\\s+from it(?:\\s+${MANA_VALUE_LIMIT})?`;

/** The mana value limit a match of `REVEAL_HAND_CHOOSE_SOURCE` names, as the words "3 less", "X less", "4 greater" (undefined for none); null when both sides carry one. */
export function revealHandLimit(match: readonly (string | undefined)[]): string | null | undefined {
  const before = match[2] === undefined ? undefined : `${match[2]} ${match[3]}`;
  const after = match[4] === undefined ? undefined : `${match[4]} ${match[5]}`;
  if (before !== undefined && after !== undefined) return null;
  return (before ?? after)?.toLowerCase().replace(/^x/, 'X');
}

/** The filter of a kind of card and its limit ("3 less", "X less", "4 greater"), as the engine's `ObjectFilter` of cards in a hand (CR 202.3e: an {X} in a cost counts 0 in a hand). */
export function revealHandFilter(
  kind: string,
  limit: string | undefined,
): ObjectFilter | undefined {
  const base = REVEAL_HAND_FILTERS[kind];
  if (base === undefined) return undefined;
  if (limit === undefined) return base;
  const [amount, direction] = limit.split(' ');
  if (amount === undefined) return undefined;
  if (direction === 'less') {
    return { ...base, manaValueAtMost: amount === 'X' ? { kind: 'x' } : Number(amount) };
  }
  return amount === 'X'
    ? undefined
    : { ...base, manaValue: { cmp: 'atLeast', value: Number(amount) } };
}
