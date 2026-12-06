/**
 * Effect rule of March of Progress: "Choose target artifact creature you control. For each creature chosen this way, create a token that's a copy of it." (CR 115.1, 608.2c, 707.2, 111.4).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.for-each-chosen-create-copy';

/**
 * `effect.for-each-chosen-create-copy`: "for each creature chosen this way, create a token that's a copy of it" (March of Progress; CR 608.2c, 707.2, 111.4): one token with the
 * copiable values of each object the "choose target ..." sentence before it named ("it" is that target, which overload turns into every such object, CR 702.96a). The engine's
 * `createCopies` of it. Not read: another noun than "creature" or "permanent", a count, an exception to the copy ("except ..."), a token that is tapped, another verb after it.
 */
export const EFFECT_FOR_EACH_CHOSEN_CREATE_COPY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    "for each creature chosen this way, create a token that's a copy of it",
    'For each creature chosen this way, create a token that’s a copy of it',
    'for each permanent chosen this way, create a token that’s a copy of it',
  ],
  rejects: [
    "for each creature chosen this way, create a token that's a copy of that creature",
    'for each creature chosen this way, create two tokens that are copies of it',
    "for each creature chosen this way, create a token that's a copy of it, except it has haste",
    "for each creature chosen this way create a token that's a copy of it",
    "for each creature chosen, create a token that's a copy of it",
    "for each creature chosen this way, create a token that's a copy of it and draw a card",
    "for each card chosen this way, create a token that's a copy of it",
    "for each creature chosen this way, create a tapped token that's a copy of it",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        pattern(
          /for each (?:creature|permanent) chosen this way, create a token that['’]s a copy of /iu,
        ),
      ),
      family<IrNoun>('noun', { only: ['noun.it'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [head, objects] = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'createCopiesOfChosenTarget',
          { objects },
          {
            start: head.span.start,
            end: r.pos,
          },
        ),
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const COPY_EACH_CHOSEN_EFFECT_RULES = [quietly(EFFECT_FOR_EACH_CHOSEN_CREATE_COPY)];
