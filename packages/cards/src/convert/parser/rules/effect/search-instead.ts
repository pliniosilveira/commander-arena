/**
 * Effect rule of Nissa's Pilgrimage (CR 701.23, 614.1a, 608.2c): the elliptical "search your library for up to three basic Forest cards instead of two" that ends "Spell mastery — If there
 * are two or more instant and/or sorcery cards in your graveyard, ... instead of two.", where the sentence before it has said what is done with the cards found (where they go, the
 * reveal, the shuffle). It says only the new number, so it means something only as the "instead" of that search, and the lowering of such a sentence is the only one that reads it
 * (`ellipticalSearch`): the engine runs the earlier `search` with the new number.
 */
import { map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, quietly, spanned } from '../registry';
import { BOUNDARY, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.search-instead';

/**
 * `effect.search-instead`: "search your library for up to three basic Forest cards instead of two" (CR 701.23). Not read: no "instead of N", the number to replace as anything but a count of two
 * or more, another zone, a place to put the cards, a reveal or a shuffle (they are the earlier sentence's).
 */
export const EFFECT_SEARCH_INSTEAD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['search'],
  cites: ['CR 701.23 (Search)', 'CR 701.23d (Search)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    'search your library for up to three basic Forest cards instead of two',
    'search your library for up to three basic land cards instead of two',
  ],
  rejects: [
    'search your library for up to three basic Forest cards',
    'search your library for up to three basic Forest cards instead of',
    'search your library for up to three basic Forest cards instead of one',
    'search your library for up to three basic Forest cards instead of X',
    'search your library for up to three basic Forest cards instead of two and put them into your hand',
    'search your graveyard for up to three basic Forest cards instead of two',
    'search your library for up to three basic Forest cards, reveal them, instead of two',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/search your library for /iu),
      family<IrNoun>('noun', { only: ['noun.library-card', 'noun.library-cards-counted'] }),
      pattern(/ instead of /iu),
      spanned(
        map(
          sequence(
            satisfy(quantity, (n) => n >= 2),
            pattern(new RegExp(BOUNDARY, 'iu')),
          ),
          ([n]) => n,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const cards = r.value[1];
    const { value, span } = r.value[3];
    const instead: IrAmount = number(value, span);
    return {
      ok: true,
      value: [makeClause(ID, 'searchInstead', { cards, instead }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const SEARCH_INSTEAD_EFFECT_RULES = [EFFECT_SEARCH_INSTEAD].map(quietly);
