/**
 * "Companion — [condition]" (CR 702.139a, Jegantha, the Wellspring): a deck-construction ability that functions only outside the game. It is read as a keyword line so the card is
 * supported; `packages/cards` checks the condition against the starting deck when a companion is chosen (`validate/companion.ts`). The set of conditions is closed: each is the wording of a
 * real card, and a wording that is not in the set is not read.
 */
import {
  MIN_MANA_VALUE_3_OR_LAND_SENTENCE,
  NO_REPEATED_MANA_SYMBOL_SENTENCE,
  PERMANENT_MANA_VALUE_2_OR_LESS_SENTENCE,
} from '../../../../validate/companion-conditions';
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/** The condition of `CompanionCondition` this rule reads, by the name the keyword's argument carries. */
export const NO_REPEATED_MANA_SYMBOL = 'noRepeatedManaSymbol';
/** Keruga's condition; the minimum mana value rides as the keyword's number argument. */
export const MIN_MANA_VALUE_OR_LAND = 'minManaValueOrLand';
/** Lurrus's condition; the maximum mana value rides as the keyword's number argument. */
export const PERMANENT_MAX_MANA_VALUE = 'permanentMaxManaValue';

/**
 * `keyword.companion`: "Companion — No card in your starting deck has more than one of the same mana symbol in its mana cost." (Jegantha) or "Companion — Your starting deck contains
 * only cards with mana value 3 or greater and land cards." (Keruga), with or without the final period. Not read: another
 * condition, another subject than "your starting deck", a plural "symbols", a second sentence, "Companion" without a condition.
 */
export const KEYWORD_COMPANION = defineRule<readonly IrKeyword[]>({
  id: 'keyword.companion',
  family: 'keyword',
  leading: ['companion'],
  cites: ['CR 702.139a (Companion)', 'CR 702.139b (Companion)'],
  examples: [
    'Companion — No card in your starting deck has more than one of the same mana symbol in its mana cost.',
    'Companion — No card in your starting deck has more than one of the same mana symbol in its mana cost',
    'Companion — Your starting deck contains only cards with mana value 3 or greater and land cards.',
    'Companion — Each permanent card in your starting deck has mana value 2 or less.',
  ],
  rejects: [
    'Companion',
    'Companion —',
    'Companion - No card in your starting deck has more than one of the same mana symbol in its mana cost.',
    'Companion — No card in your starting deck has more than one of the same mana symbol in its mana cost. Draw a card.',
    'Companion — No card in your starting deck has more than two of the same mana symbol in its mana cost.',
    'Companion — No card in your deck has more than one of the same mana symbol in its mana cost.',
    'Companion — No card in your starting deck has more than one of the same mana symbols in its mana cost.',
    'Companion — Each creature card in your starting deck has a different name.',
    'Companion — Each permanent card in your starting deck has mana value 3 or less.',
    'Companion — Your starting deck contains only cards with mana value 3 or greater.',
    'Companion — Your starting deck contains only cards with mana value 4 or greater and land cards.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      map(
        sequence(
          pattern(/[Cc]ompanion — /u),
          choice<{ name: string; min: number | null }>(
            map(literal(PERMANENT_MANA_VALUE_2_OR_LESS_SENTENCE), () => ({
              name: PERMANENT_MAX_MANA_VALUE,
              min: 2,
            })),
            map(literal(NO_REPEATED_MANA_SYMBOL_SENTENCE), () => ({
              name: NO_REPEATED_MANA_SYMBOL,
              min: null,
            })),
            map(literal(MIN_MANA_VALUE_3_OR_LAND_SENTENCE), () => ({
              name: MIN_MANA_VALUE_OR_LAND,
              min: 3,
            })),
          ),
          pattern(/\.?(?![\p{L}\p{N}])/u),
        ),
        ([, condition]) => condition,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: condition, span } = r.value;
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'companion',
      params: [
        { kind: 'name', name: condition.name, span, rule: 'keyword.companion' },
        ...(condition.min === null
          ? []
          : [{ kind: 'number' as const, value: condition.min, span }]),
      ],
      span,
      rule: 'keyword.companion',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

export const COMPANION_KEYWORD_RULES = [KEYWORD_COMPANION];
