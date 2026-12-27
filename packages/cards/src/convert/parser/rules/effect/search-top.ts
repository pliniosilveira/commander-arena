/**
 * `effect.search-to-top`: "Target player searches their library for a card, then shuffles and puts that card on top." (Varragoth, Bloodsky Sire) and "Choose two target players.
 * Each of them searches their library for a card, then shuffles and puts that card on top." (Scheming Symmetry; CR 115.1, 115.3, 701.23, 701.24b, 101.4). Each player named
 * searches their own library; the card found is left out of the shuffle and put on top. The engine's `search` with a target player.
 */
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrDestinationList, IrFlag, IrNoun, Span } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.search-to-top';

const flag = (value: boolean, span: Span): IrFlag => ({
  kind: 'flag',
  value,
  span,
  rule: RULE,
});

/** "Two target players" (CR 115.3: two different ones, one slot). */
const twoTargetPlayers = (span: Span): IrNoun => ({
  kind: 'noun',
  det: 'target',
  filter: { player: 'any', raw: 'two target players' } as IrNoun['filter'],
  count: { kind: 'number', value: 2, span },
  upTo: false,
  plural: true,
  other: false,
  span,
  rule: RULE,
});

export const EFFECT_SEARCH_TO_TOP = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['target', 'choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 115.3 (Targets)',
    'CR 701.23 (Search)',
    'CR 701.24 (Shuffle)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'target player searches their library for a card, then shuffles and puts that card on top',
    'choose two target players. Each of them searches their library for a card, then shuffles and puts that card on top',
  ],
  rejects: [
    'target player searches their library for a card, then shuffles',
    'target player searches their library for a card, then puts that card on top',
    'target player searches your library for a card, then shuffles and puts that card on top',
    'target opponent searches their library for a card, then shuffles and puts that card on the bottom',
    'choose two target players. Each of them searches their library for two cards, then shuffles and puts them on top',
    'choose three target players. Each of them searches their library for a card, then shuffles and puts that card on top',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const subject = choice<IrNoun>(
        map(spanned(pattern(/choose two target players\. each of them/iu)), ({ span }) =>
          twoTargetPlayers(span),
        ),
        satisfy(
          family<IrNoun>('noun'),
          (n) => n.det === 'target' && n.filter.player === 'any' && !n.plural,
        ),
      );
      const head = sequence(
        subject,
        literal(' searches their library for '),
        satisfy(family<IrNoun>('noun', { only: ['noun.library-card'] }), (n) => !n.plural),
        spanned(pattern(new RegExp(`, then shuffles and puts that card on top${BOUNDARY}`, 'iu'))),
      )(ctx, pos);
      if (!head.ok) return head;
      const [player, , cards, tail] = head.value;
      return { ok: true, value: { player, cards, span: tail.span }, pos: head.pos };
    },
    ({ player, cards, span }) => {
      const destinations: IrDestinationList = {
        kind: 'destinations',
        items: [
          {
            kind: 'zoneSpec',
            zone: 'library',
            whose: 'you',
            position: 'top',
            count: 1,
            span,
            rule: RULE,
          },
        ],
        span,
        rule: RULE,
      };
      return {
        verb: 'search',
        args: {
          player,
          cards,
          destinations,
          reveal: flag(false, span),
          shuffle: flag(true, span),
        },
      };
    },
  ),
});

export const SEARCH_TOP_RULES = [EFFECT_SEARCH_TO_TOP];
