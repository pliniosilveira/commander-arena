/**
 * Effect rule of Hate Mirage (issue 156): "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature. Those tokens
 * gain haste. Exile them at the beginning of the next end step." The first sentence is `effect.choose-target`'s, the last two are `effect.made-tokens-gain-keywords` and
 * `effect.end-step-made-tokens`; only the second sentence is read here. The lowering is `lower/hate-mirage.ts`.
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-each-of-those-creatures';
const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.copy-each-of-those-creatures`: "For each of those creatures, create a token that's a copy of that creature." (CR 707.2, 111.4, 608.2c: a token for each target the sentence
 * before chose, with the copiable values of that permanent and nothing else). "Those creatures" are the targets of that sentence, as "each of them" is (the binding pass reads the same
 * group). The engine's `createCopies` of the targets with no exception. Not read: an exception ("except it has haste"), "it" for the permanent, "for each creature", a tapped token,
 * another number of tokens, more words after.
 */
export const EFFECT_COPY_EACH_OF_THOSE_CREATURES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "for each of those creatures, create a token that's a copy of that creature",
    'For each of those creatures, create a token that’s a copy of that creature',
    "for each of those permanents, create a token that's a copy of that permanent",
  ],
  rejects: [
    "for each of those creatures, create a token that's a copy of that creature, except it has haste",
    "for each of those creatures, create a token that's a copy of it",
    "for each of them, create a token that's a copy of that creature",
    "for each creature, create a token that's a copy of that creature",
    "for each of those creatures, create a tapped token that's a copy of that creature",
    'for each of those creatures, create two tokens that are copies of that creature',
    "for each of those creatures, create a token that's a copy of that creature and draw a card",
    "for each of those creatures, create a token that's a copy of that creatures",
    "for each of those, create a token that's a copy of that creature",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `for each of those (?:creatures|permanents), create a token that['’]s a copy of that (?:creature|permanent)${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    // The same group as "each of them": the targets of the sentence before (the binding pass reads these words).
    const objects: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'each of them' },
      upTo: false,
      plural: true,
      other: false,
      span: r.value.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'createCopiesOfThose', { objects }, r.value.span)],
      pos: r.pos,
    };
  },
});

export const HATE_MIRAGE_EFFECT_RULES = [quietly(EFFECT_COPY_EACH_OF_THOSE_CREATURES)];
