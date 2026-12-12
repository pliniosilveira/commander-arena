/**
 * Noun rules of the reanimation group of the Judith deck (issue 948): "any number of target creature and/or planeswalker cards in graveyards" (Command the Dreadhorde).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { graveyardPhrase } from './phrases';

/**
 * `noun.any-number-target-cards-in-graveyards`: "any number of target creature and/or planeswalker cards in graveyards" (CR 115.1, 601.2c, 404.1): no fewest and no most, cards of
 * every player's graveyard (no owner), the plural phrase of `noun.target-cards-in-your-graveyard` said with "in" and "graveyards". Its own rule, so it is read only where an effect asks
 * for it by its id (`effect.choose-graveyard-cards`). The lowering reads it as the engine's slot `anyNumber`. Not read: your graveyard only, "a graveyard", "from graveyards", "any number
 * of target cards" with no zone, "any number of cards in graveyards" (no target), the singular, "other target".
 */
export const NOUN_ANY_NUMBER_TARGET_CARDS_IN_GRAVEYARDS = defineRule<IrNoun>({
  id: 'noun.any-number-target-cards-in-graveyards',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 404.1 (Graveyard)'],
  examples: [
    'any number of target creature and/or planeswalker cards in graveyards',
    'any number of target creature cards in graveyards',
    'any number of target cards in graveyards',
  ],
  rejects: [
    'any number of target creature cards in your graveyard',
    'any number of target creature cards in a graveyard',
    'any number of target creature cards from graveyards',
    'any number of target creature cards',
    'any number of creature cards in graveyards',
    'any number of target creature card in graveyards',
    'any number of other target creature cards in graveyards',
    'any target creature card in graveyards',
  ],
  parse: (ctx, pos) => {
    const r = sequence(pattern(/any number of target /iu), graveyardPhrase(true, 'inGraveyards'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const [, filter] = r.value;
    if (filter.controller !== undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter,
        upTo: false,
        plural: true,
        other: false,
        anyNumber: true,
        span: { start: pos, end: r.pos },
        rule: 'noun.any-number-target-cards-in-graveyards',
      },
      pos: r.pos,
    };
  },
});

export const JUDITH_REANIMATE_NOUN_RULES = [NOUN_ANY_NUMBER_TARGET_CARDS_IN_GRAVEYARDS];
