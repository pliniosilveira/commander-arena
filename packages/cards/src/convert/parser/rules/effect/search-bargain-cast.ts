/**
 * `effect.cast-exiled-if-bargained`: what follows a search that exiled its card face down (Bargain).
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.cast-exiled-if-bargained';

/**
 * `effect.cast-exiled-if-bargained` (CR 702.166b, 608.2g, 118.9, 406.3): "if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is N
 * or less. put the exiled card into your hand if it wasn't cast this way", after a search that exiled a card face down. Not read: another condition, another limit, or a sentence that
 * puts the card elsewhere.
 */
export const EFFECT_CAST_EXILED_IF_BARGAINED = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['if'],
  cites: ['CR 702.166b (Bargain)', 'CR 608.2g (Casting during resolution)', 'CR 406.3 (Exile)'],
  examples: [
    "if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. put the exiled card into your hand if it wasn't cast this way",
  ],
  rejects: [
    "if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less",
    "you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. put the exiled card into your hand if it wasn't cast this way",
    "if ~ was kicked, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. put the exiled card into your hand if it wasn't cast this way",
    "if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or greater. put the exiled card into your hand if it wasn't cast this way",
    "if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell's mana value is 4 or less. put the exiled card into your graveyard if it wasn't cast this way",
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const r = spanned(
        pattern(
          /if ~ was bargained, you may cast the exiled card without paying its mana cost if that spell['’]s mana value is (\d+) or less\. put the exiled card into your hand if it wasn['’]t cast this way(?![\p{L}\p{N}])/iu,
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: { value: Number(r.value.value[1]), span: r.value.span },
        pos: r.pos,
      };
    },
    (limit: { value: number; span: { start: number; end: number } }) => ({
      verb: 'castExiledIfBargained',
      args: { limit: { kind: 'number' as const, value: limit.value, span: limit.span } },
    }),
  ),
});

export const SEARCH_BARGAIN_CAST_EFFECT_RULES = [EFFECT_CAST_EXILED_IF_BARGAINED];
