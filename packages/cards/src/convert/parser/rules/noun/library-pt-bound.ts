/**
 * `noun.library-card-pt-bound`: "a creature card with power 2 or less" and "... with toughness 2 or less" as what a search looks for (Imperial Recruiter, Recruiter of the Guard; CR 701.23a,
 * 208.1): one creature card of the library phrase whose power or toughness is at most or at least the number. Its own rule, read only where the search asks for it by id (`effect.search`), so
 * the plain library noun is unchanged. The filter carries the bound as `power` or `toughness` (`atMost` or `atLeast`). Only a creature card: another card has no power or toughness to read.
 */
import { map, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { libraryPhrase } from './library';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

export const NOUN_LIBRARY_CARD_PT_BOUND = defineRule<IrNoun>({
  id: 'noun.library-card-pt-bound',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 701.23a (Search)', 'CR 208.1 (Power/Toughness)'],
  examples: [
    'a creature card with power 2 or less',
    'a creature card with toughness 2 or less',
    'a green creature card with power 4 or greater',
  ],
  rejects: [
    'a creature card with power 2',
    'a creature card with power X or less',
    'an artifact card with power 2 or less',
    'creature cards with power 2 or less',
    'a creature card with power or toughness 2 or less',
    'a creature card',
  ],
  parse: node<Bare, IrNoun>(
    'noun.library-card-pt-bound',
    map(
      sequence(
        pattern(/an? /iu),
        satisfy(
          libraryPhrase(false),
          (f) => f.types?.length === 1 && f.types[0] === 'creature' && f.anyOf === undefined,
        ),
        pattern(new RegExp(` with (power|toughness) (\\d+) or (less|greater)${BOUNDARY}`, 'u')),
      ),
      ([, filter, pt]): Bare => {
        const bound = {
          cmp: pt[3] === 'less' ? 'atMost' : 'atLeast',
          value: Number(pt[2]),
        } as const;
        return {
          kind: 'noun',
          det: 'a',
          filter: { ...filter, ...(pt[1] === 'power' ? { power: bound } : { toughness: bound }) },
          upTo: false,
          plural: false,
          other: false,
        };
      },
    ),
    (b) => b,
  ),
});
