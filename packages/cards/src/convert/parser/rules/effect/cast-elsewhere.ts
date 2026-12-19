/**
 * Effect rules of the "cast" group of the Kellan, the Kid deck (issue 1148): free casts of a card the game picks or the ability found (CR 608.2d, 608.2g, 118.9).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, single } from './operands';

const AT_RANDOM_ID = 'effect.cast-free-at-random';

/**
 * `effect.cast-free-at-random`: "choose one of them at random. You may cast it without paying its mana cost" (River Song's Diary; CR 608.2d: nobody chooses, the game picks; CR 608.2g,
 * 118.9: the controller may cast that card as this resolves without paying its mana cost). "Them" are the cards an intervening "if there are ... cards exiled with ~" counted, which
 * the lowering requires. Not read: "choose two of them", a card the controller chooses, "play it", "cast it" with no "you may", a second instruction after it.
 */
export const EFFECT_CAST_FREE_AT_RANDOM = defineRule<Clauses>({
  id: AT_RANDOM_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    'choose one of them at random. You may cast it without paying its mana cost',
    'Choose one of them at random. You may cast it without paying its mana cost',
  ],
  rejects: [
    'choose one of them. You may cast it without paying its mana cost',
    'choose two of them at random. You may cast them without paying their mana costs',
    'choose one of them at random. You may play it without paying its mana cost',
    'choose one of them at random. Cast it without paying its mana cost',
    'choose one of them at random. You may cast it without paying its mana cost and draw a card',
    'choose one of them at random',
  ],
  parse: single(
    AT_RANDOM_ID,
    spanned(
      pattern(
        /choose one of them at random\. you may cast it without paying its mana cost(?![\p{L}\p{N}])(?! and\b| then\b|,)/iu,
      ),
    ),
    ({ span }) => {
      const objects: IrNoun = {
        kind: 'noun',
        det: 'linkedExile',
        filter: { raw: 'one of them' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: AT_RANDOM_ID,
      };
      return {
        verb: 'castFree',
        args: {
          objects,
          play: flag(AT_RANDOM_ID, false, span),
          mayWritten: flag(AT_RANDOM_ID, true, span),
          oneOfThem: flag(AT_RANDOM_ID, true, span),
          atRandom: flag(AT_RANDOM_ID, true, span),
        },
      };
    },
  ),
});

export const CAST_ELSEWHERE_EFFECT_RULES = [EFFECT_CAST_FREE_AT_RANDOM];
