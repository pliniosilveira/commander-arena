/**
 * "Create your choice of a Blood token, a Clue token, or a Food token" (Transmutation Font; CR 111.10, 608.2d): the controller chooses one of the predefined tokens as the effect
 * resolves and creates it. The engine's `chooseOne`, one `createToken` option for each kind (`lower/token-your-choice.ts`).
 */
import { fail, literal, many, map, sequence } from '../../combinators';
import type { IrNameArg, IrToken } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.create-your-choice-of-token';

/** The most kinds one choice offers. */
const MOST_KINDS = 4;

const PREDEFINED = family<IrToken>('token', { only: ['token.predefined'] });

/**
 * `effect.create-your-choice-of-token`: "create your choice of a Blood token, a Clue token, or a Food token" (CR 111.10, 608.2d). Two to four different predefined tokens, one of each
 * kind to create, one token of the kind the controller picks. Not read: one kind, a kind twice, a number other than one, a tapped token, a Role token (it needs a permanent to be
 * attached to), a token that is not predefined, "and" for "or", a trailing clause.
 */
export const EFFECT_CREATE_YOUR_CHOICE_OF_TOKEN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['create'],
  cites: ['CR 111.10 (Tokens)', 'CR 111.2 (Tokens)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'create your choice of a Blood token, a Clue token, or a Food token',
    'create your choice of a Food token or a Treasure token',
    'create your choice of a Clue token, a Food token, a Treasure token, or a Blood token',
  ],
  rejects: [
    'create your choice of a Blood token',
    'create your choice of a Blood token or a Blood token',
    'create your choice of a Blood token, a Clue token, a Food token, a Treasure token, or a Gold token',
    'create your choice of a Blood token, a Clue token, and a Food token',
    'create your choice of two Blood tokens or a Clue token',
    'create your choice of a tapped Blood token or a Clue token',
    'create your choice of a Wicked Role token or a Clue token',
    'create your choice of a 1/1 white Soldier creature token or a Clue token',
    'create your choice of a Blood token, a Clue token, or a Food token for each land you control',
    'create a Blood token, a Clue token, or a Food token',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('create your choice of '),
        PREDEFINED,
        many(
          map(
            sequence((c, at) => {
              for (const sep of [', or ', ', ', ' or ']) {
                const s = literal(sep)(c, at);
                if (s.ok) return s;
              }
              return fail(c, at);
            }, PREDEFINED),
            ([, token]) => token,
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, first, rest] = r.value.value;
    const tokens = [first, ...rest];
    const names = tokens.map((t) => t.predefined);
    const plain = tokens.every(
      (t) =>
        t.predefined !== undefined &&
        !t.predefined.endsWith(' Role') &&
        t.count.kind === 'number' &&
        t.count.value === 1 &&
        t.tapped !== true &&
        t.abilities === undefined &&
        t.named === undefined,
    );
    if (
      !plain ||
      tokens.length < 2 ||
      tokens.length > MOST_KINDS ||
      new Set(names).size !== names.length ||
      // The text after the last kind ends the instruction (a "for each ..." or another clause is not read).
      !/^(?:\.|$)/u.test(ctx.text.slice(r.pos))
    ) {
      return fail(ctx, pos);
    }
    const span = r.value.span;
    const kinds: IrNameArg = { kind: 'name', name: names.join(','), span, rule: ID };
    return { ok: true, value: [makeClause(ID, 'createTokenChoice', { kinds }, span)], pos: r.pos };
  },
});

export const TOKEN_YOUR_CHOICE_EFFECT_RULES = [EFFECT_CREATE_YOUR_CHOICE_OF_TOKEN];
