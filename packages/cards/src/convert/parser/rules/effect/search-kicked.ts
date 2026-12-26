/**
 * Effect rule of The Five Doctors: "Search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library
 * this way, shuffle. If ~ was kicked, put those cards onto the battlefield instead of putting them into your hand." (CR 701.23 Search, 702.33b Kicker, 608.2c, 701.24 Shuffle).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrClause } from '../../ir/types';
import { defineRule, family } from '../registry';
import type { Clauses } from './operands';

const RULE = 'effect.search-if-kicked-battlefield';

/**
 * `effect.search-if-kicked-battlefield`: three sentences that are one instruction (kept together by `splitSentences`): a search that puts the cards found into the hand; "If you search
 * your library this way, shuffle."; and "If ~ was kicked, put those cards onto the battlefield instead of putting them into your hand." The lowering is the search put into the hand or
 * onto the battlefield on `kicked`, followed by that shuffle. Not read: another condition or destination, a search of one zone, another player.
 */
export const EFFECT_SEARCH_IF_KICKED_BATTLEFIELD = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23a (Search)',
    'CR 702.33b (Kicker)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.24a (Shuffle)',
  ],
  examples: [
    'search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library this way, shuffle. If ~ was kicked, put those cards onto the battlefield instead of putting them into your hand',
  ],
  rejects: [
    'search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library this way, shuffle',
    'search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library this way, shuffle. If ~ was kicked, put those cards into your graveyard instead of putting them into your hand',
    'search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library this way, shuffle. If you control a creature, put those cards onto the battlefield instead of putting them into your hand',
  ],
  parse: (ctx, pos) => {
    const search = family<Clauses>('effect', { only: ['effect.search'] })(ctx, pos);
    if (!search.ok) return search;
    const rest = sequence(
      literal('. If you search your library this way, shuffle. If '),
      literal('~'),
      pattern(
        / was kicked, put those cards onto the battlefield instead of putting them into your hand(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, search.pos);
    if (!rest.ok) return rest;
    const [clause, ...more] = search.value;
    if (clause === undefined || more.length > 0 || clause.verb !== 'search') return fail(ctx, pos);
    const value: IrClause = {
      ...clause,
      verb: 'searchIfKickedBattlefield',
      span: { start: pos, end: rest.pos },
      rule: RULE,
    };
    return { ok: true, value: [value], pos: rest.pos };
  },
});

export const SEARCH_KICKED_EFFECT_RULES = [EFFECT_SEARCH_IF_KICKED_BATTLEFIELD];
