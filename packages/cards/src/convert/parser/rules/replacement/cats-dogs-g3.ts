/**
 * Replacement rules of the Raining Cats and Dogs deck, group 3 (issue 147): Alms Collector's "If an opponent would draw two or more cards, instead you and that player each draw a
 * card." (the engine's `drawSplit`) and Jinnie Fay's "If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1
 * green Dog creature tokens with vigilance." (`tokensInstead` in `either` mode). CR 614.1a, 614.5, 616.1.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrAmount, IrClause, IrToken } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { customToken } from '../token/index';
import { everyToken } from './hashaton-group-3';
import { replacement } from './shared';

const thatMany = map(
  spanned(pattern(/that many(?![\p{L}\p{N}])/iu)),
  ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
);

/**
 * `replacement.draw-split`: "If an opponent would draw two or more cards, instead you and that player each draw a card." (CR 614.1a, 614.11, 121.2): a draw of two or more cards by
 * an opponent of the controller does not happen; the controller and then that player draw one card each. Not read: another count ("three or more", "a card"), another player ("a
 * player"), another result ("that player draws a card"), a missing period or "instead".
 */
export const REPLACEMENT_DRAW_SPLIT = defineRule<IrAbility>({
  id: 'replacement.draw-split',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.11 (Replacement Effects)',
    'CR 121.2 (Drawing a Card)',
  ],
  examples: [
    'If an opponent would draw two or more cards, instead you and that player each draw a card.',
  ],
  rejects: [
    'If an opponent would draw two or more cards, instead you and that player each draw a card',
    'If an opponent would draw two or more cards, you and that player each draw a card.',
    'If an opponent would draw three or more cards, instead you and that player each draw a card.',
    'If an opponent would draw a card, instead you and that player each draw a card.',
    'If a player would draw two or more cards, instead you and that player each draw a card.',
    'If you would draw two or more cards, instead you and that player each draw a card.',
    'If an opponent would draw two or more cards, instead you and that player each draw two cards.',
    'If an opponent would draw two or more cards, instead that player draws a card.',
    'If an opponent would draw two or more cards, instead you and that player each draw a card. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal(
        'if an opponent would draw two or more cards, instead you and that player each draw a card',
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'drawSplit',
      args: {},
      optional: false,
      span,
      rule: 'replacement.draw-split',
    };
    return { ok: true, value: replacement('replacement.draw-split', span, event), pos: r.pos };
  },
});

/**
 * `replacement.tokens-either`: "If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature
 * tokens with vigilance." (CR 614.1a, 614.5, 616.1): optional; every token the controller would create at once is replaced by as many of one of the two tokens the text describes, or
 * left as it is. Not read: another player, a kind of tokens ("one or more creature tokens"), a count other than "that many", three tokens, a missing "may", period or "instead".
 */
export const REPLACEMENT_TOKENS_EITHER = defineRule<IrAbility>({
  id: 'replacement.tokens-either',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 111.2 (Tokens)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
  ],
  rejects: [
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance',
    'If you would create one or more tokens, instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste.',
    'If you would create one or more tokens, you may instead create two 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    'If an opponent would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    'If you would create one or more creature tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.tokens-either';
    const r = sequence(
      literal('if you would create one or more tokens, you may instead create '),
      customToken(thatMany, true),
      literal(' or '),
      customToken(thatMany, true),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const first: IrToken = { ...r.value[1], span, rule: id };
    const second: IrToken = { ...r.value[3], span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'tokensInstead',
      args: {
        what: everyToken(span, id),
        token: first,
        token2: second,
        either: { kind: 'flag', value: true, span, rule: id },
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const CATS_DOGS_G3_REPLACEMENT_RULES = [
  REPLACEMENT_DRAW_SPLIT,
  REPLACEMENT_TOKENS_EITHER,
].map(quietly);
