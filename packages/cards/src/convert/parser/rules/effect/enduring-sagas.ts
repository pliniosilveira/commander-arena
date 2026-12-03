/**
 * Effect rules of the Enduring Enchantments deck, group A (issue 131, Sagas): "for each creature card exiled this way, you gain 1 life" (The Binding of the Titans).
 */
import { fail, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { FOR_EACH_AMOUNTS } from '../amount/kicked';
import { scaled } from '../amount/scaled';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { impliedYou } from './player';

const FOR_EACH_GAIN_LIFE = 'effect.for-each-gain-life';

/**
 * `effect.for-each-gain-life`: "for each creature card exiled this way, you gain 1 life" (The Binding of the Titans; CR 608.2c, 119.1: the count is taken as the instruction runs; the
 * same instruction as "you gain 1 life for each creature card exiled this way", said with the count first). A number of life above one multiplies the count. Not read: another
 * subject ("that player gains"), X, "equal to", no comma, more words after "life".
 */
export const EFFECT_FOR_EACH_GAIN_LIFE = defineRule<Clauses>({
  id: FOR_EACH_GAIN_LIFE,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 119.1 (Life)'],
  examples: [
    'for each creature card exiled this way, you gain 1 life',
    'for each creature you control, you gain 2 life',
    'for each card exiled this way, you gain 1 life',
  ],
  rejects: [
    'for each creature card exiled this way, you gain X life',
    'for each creature card exiled this way, that player gains 1 life',
    'for each creature card exiled this way you gain 1 life',
    'for each creature card exiled this way, you gain life',
    'for each creature card exiled this way, you gain 1 life and draw a card',
    'for each creature card exiled this way, you lose 1 life',
    'for each creature card exiled, you gain 1 life',
    'for each creature card exiled this way, gain 1 life',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Quiet: another instruction after "For each ..." stops where the older rules stop (at "For each").
      quiet(family<IrAmount>('amount', { only: FOR_EACH_AMOUNTS })),
      pattern(/, you gain (\d+) life(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [each, gained] = r.value;
    const value = Number(gained[1]);
    const quantity: IrAmount = {
      kind: 'number',
      value,
      span: { start: each.span.end, end: r.pos },
    };
    const amount = scaled(quantity, each);
    if (amount === null) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          FOR_EACH_GAIN_LIFE,
          'gainLife',
          { player: impliedYou(FOR_EACH_GAIN_LIFE, each.span.end), amount },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

const CHOOSE_TOKENS = 'effect.choose-tokens-different-names';

/**
 * `effect.choose-tokens-different-names`: "choose any number of artifact tokens and/or creature tokens you control with different names" (Battle for Bretagard; CR 608.2d, 201.2, 111.4:
 * the controller chooses as the instruction resolves, not a target; no two of the tokens chosen have the same name). The engine's `chooseObjects` of any number, with `differentNames`.
 * The tokens chosen are what the next sentence ("for each of them") reads. Not read: another kind of token, a number, "target", another owner, no "different names".
 */
export const EFFECT_CHOOSE_TOKENS_DIFFERENT_NAMES = defineRule<Clauses>({
  id: CHOOSE_TOKENS,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 201.2 (Names)', 'CR 111.4 (Tokens)'],
  examples: [
    'choose any number of artifact tokens and/or creature tokens you control with different names',
    'Choose any number of artifact tokens and/or creature tokens you control with different names',
  ],
  rejects: [
    'choose any number of artifact tokens and/or creature tokens you control',
    'choose any number of target artifact tokens and/or creature tokens you control with different names',
    'choose any number of creature tokens you control with different names',
    'choose two artifact tokens and/or creature tokens you control with different names',
    'choose any number of artifact tokens and/or creature tokens an opponent controls with different names',
    'choose any number of artifact tokens and/or creature tokens you control with different names and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /choose any number of artifact tokens and\/or creature tokens you control with different names(?![\p{L}\p{N},])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(CHOOSE_TOKENS, 'chooseTokensDifferentNames', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const COPY_EACH_CHOSEN = 'effect.for-each-of-them-create-copy';

/**
 * `effect.for-each-of-them-create-copy`: "for each of them, create a token that's a copy of it" (Battle for Bretagard; CR 707.2, 111.4, 608.2d): one token with the copiable values of each
 * permanent the sentence before chose. The engine's `createCopies` of what the `chooseObjects` before it chose; the lowering refuses it after anything else. Not read: "target", a count,
 * an exception to the copy ("except ..."), another verb.
 */
export const EFFECT_FOR_EACH_OF_THEM_CREATE_COPY = defineRule<Clauses>({
  id: COPY_EACH_CHOSEN,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "for each of them, create a token that's a copy of it",
    'For each of them, create a token that’s a copy of it',
  ],
  rejects: [
    "for each of them, create a token that's a copy of that token",
    'for each of them, create two tokens that are copies of it',
    "for each of them, create a token that's a copy of it, except it has haste",
    "for each of them create a token that's a copy of it",
    "for each of those, create a token that's a copy of it",
    "for each of them, create a token that's a copy of it and draw a card",
    'for each of them, create a token',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/for each of them, create a token that['’]s a copy of it(?![\p{L}\p{N},])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(COPY_EACH_CHOSEN, 'createCopiesOfChosen', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const ENDURING_SAGAS_EFFECT_RULES = [
  EFFECT_FOR_EACH_GAIN_LIFE,
  quietly(EFFECT_CHOOSE_TOKENS_DIFFERENT_NAMES),
  quietly(EFFECT_FOR_EACH_OF_THEM_CREATE_COPY),
];
