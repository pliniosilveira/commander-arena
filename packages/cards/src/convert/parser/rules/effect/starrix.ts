/**
 * Effect rule of Auspicious Starrix (Enhanced Evolution deck, issue 198): "Exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has
 * mutated. Put those permanent cards onto the battlefield." (CR 701.13, 107.3c, 608.2c, 110.2a). The two sentences are one instruction, kept together by the segmenter
 * (`segment-exile-until-count.ts`): "those permanent cards" are the cards the first sentence exiled and counted. The lowering is `lower/exile-until-count.ts`.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { libraryPhrase } from '../noun/library';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-top-until-x-put-onto-battlefield';

/**
 * `effect.exile-top-until-x-put-onto-battlefield`: the controller exiles cards from the top of their own library until a number of cards of the kind named is exiled (the number is what the
 * "where X is" says), then puts those cards, and only those, onto the battlefield under their control; the other cards stay exiled. The engine's `exileUntilFound` (`count`, `onlyFound`) and
 * `moveToZone`. Not read: another player's library, a fixed number or "a", the cards put anywhere else or tapped, "may", "the rest", a second kind in the second sentence, anything after it.
 */
export const EFFECT_EXILE_TOP_UNTIL_X_PUT_ONTO_BATTLEFIELD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 107.3c (Numbers and Symbols)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield',
    "exile cards from the top of your library until you exile X creature cards, where X is that creature's power. Put those creature cards onto the battlefield",
  ],
  rejects: [
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards into your hand',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield tapped',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those creature cards onto the battlefield',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those cards onto the battlefield',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. You may put those permanent cards onto the battlefield',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield and the rest on the bottom',
    "exile cards from the top of target player's library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield",
    'exile cards from the top of your library until you exile two permanent cards. Put those permanent cards onto the battlefield',
    'exile cards from the top of your library until you exile a permanent card, where X is the number of times ~ has mutated. Put that card onto the battlefield',
    'exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield. Draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile cards from the top of your library until you exile x '),
      libraryPhrase(true),
      literal(', '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('. put those '),
      libraryPhrase(true),
      pattern(new RegExp(` onto the battlefield${BOUNDARY}(?! tapped| under| attached)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter, , count, , again] = r.value;
    // "Those permanent cards" are the cards the first sentence counted: the same kind, said again.
    if (filter.raw?.toLowerCase() !== again.raw?.toLowerCase()) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const card: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'exileUntilCountPut', { card, count }, span)],
      pos: r.pos,
    };
  },
});

export const STARRIX_EFFECT_RULES = [EFFECT_EXILE_TOP_UNTIL_X_PUT_ONTO_BATTLEFIELD];
