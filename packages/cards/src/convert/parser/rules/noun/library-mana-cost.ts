/**
 * `noun.library-card-mana-cost`: "an artifact card with mana cost {0} or {1}" as what a search looks for (Urza's Saga, CR 701.23, 202.1, 107.4a): one card of the library phrase whose mana
 * cost is exactly one of the costs said, symbol for symbol. A mana cost is not a mana value: a card with no mana cost (a land, CR 202.1b) has no mana cost {0}, though its mana value is 0,
 * so this is not the "mana value 0" rule. Its own rule, read only where the search asks for it by id (`effect.search`), so the plain library noun is unchanged. The filter carries the costs
 * as `manaCostOneOf`.
 */
import { isValidManaSymbol } from '@commander-arena/engine';
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/** One mana cost: its symbols in braces, with at least one ("{1}", "{1}{G}"). */
const COST = '(?:\\{[^{}]+\\})+';
/** One cost, or two or more joined by "or" ("{0} or {1}"), or by commas with ", or " before the last ("{0}, {1}, or {2}"). */
const COSTS = `${COST}(?: or ${COST}|(?:, ${COST})+, or ${COST})?`;

/** The symbols of a written cost: "{1}{G}" is ["1", "G"]. */
function symbolsOf(cost: string): string[] {
  return [...cost.matchAll(/\{([^{}]+)\}/gu)].map((m) => m[1] ?? '');
}

export const NOUN_LIBRARY_CARD_MANA_COST = defineRule<IrNoun>({
  id: 'noun.library-card-mana-cost',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 202.1 (Mana Cost)', 'CR 107.4a (Mana Symbols)'],
  examples: [
    'an artifact card with mana cost {0} or {1}',
    'an artifact card with mana cost {1}',
    'a creature card with mana cost {1}{G}',
    'an artifact card with mana cost {0}, {1}, or {2}',
  ],
  rejects: [
    'an artifact card with mana cost {0} or',
    'an artifact card with mana cost {0} or {1} or less',
    'an artifact card with mana cost 0',
    'an artifact card with mana cost {Q}',
    'an artifact card with mana cost {0}, {1} or {2}',
    'an artifact card with mana value 1',
    'artifact cards with mana cost {0} or {1}',
    'an artifact card',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-mana-cost',
    (ctx, pos) => {
      const r = sequence(
        pattern(/an? /iu),
        libraryPhrase(false),
        pattern(new RegExp(` with mana cost (${COSTS})${BOUNDARY}`, 'u')),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, filter, said] = r.value;
      const costs = (said[1] ?? '').split(/ or |, or |, /u).map((c) => symbolsOf(c.trim()));
      if (costs.some((symbols) => symbols.length === 0 || !symbols.every(isValidManaSymbol))) {
        return fail(ctx, pos);
      }
      return {
        ok: true,
        value: {
          kind: 'noun',
          det: 'a',
          filter: { ...filter, manaCostOneOf: costs },
          upTo: false,
          plural: false,
          other: false,
        } satisfies Bare,
        pos: r.pos,
      };
    },
    (b) => b,
  ),
});
