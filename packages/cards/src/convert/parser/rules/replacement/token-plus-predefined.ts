/**
 * "If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead." (Donatello, the Brains; CR 614.1a, 111.2, 614.5,
 * 616.1): the engine's `tokensInstead` in `plusOne` mode, for a predefined token.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrAmount, IrClause, IrToken } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { everyToken } from './hashaton-group-3';
import { replacement } from './shared';

const A = map(
  spanned(pattern(/a(?![\p{L}\p{N}])/iu)),
  ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
);

/**
 * `replacement.tokens-plus-predefined`: "If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead." (CR 614.1a,
 * 111.2, 614.5: the tokens stay and one predefined token is made too, whatever the creation made; a creation is replaced once by one effect). Not read: a kind of token
 * ("creature tokens"), another player, "an additional" or another count, a token that is not the Mutagen, a missing period or "instead".
 */
export const REPLACEMENT_TOKENS_PLUS_PREDEFINED = defineRule<IrAbility>({
  id: 'replacement.tokens-plus-predefined',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 111.2 (Tokens)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead.',
  ],
  rejects: [
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead',
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created.',
    'If one or more tokens would be created under your control, those tokens plus two Mutagen tokens are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Wicked token are created instead.',
    'If one or more creature tokens would be created under your control, those tokens plus a Mutagen token are created instead.',
    'If one or more tokens would be created under an opponent’s control, those tokens plus a Mutagen token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.tokens-plus-predefined';
    const r = sequence(
      literal('if one or more tokens would be created under your control, those tokens plus '),
      A,
      literal(' Mutagen token are created instead.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const token: IrToken = {
      kind: 'token',
      predefined: 'Mutagen',
      count: r.value[1],
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'tokensInstead',
      args: {
        what: everyToken(span, id),
        token,
        plusOne: { kind: 'flag', value: true, span, rule: id },
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const TOKEN_PLUS_PREDEFINED_REPLACEMENT_RULES = [REPLACEMENT_TOKENS_PLUS_PREDEFINED].map(
  quietly,
);
