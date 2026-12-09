/**
 * `token.copies-x`: "X tokens that are copies of another target creature you control" (Prismari deck, group 1, D-638, CR 707.2, 111.4, 107.3c): X tokens, each with the copiable values of
 * one permanent, the X of the spell or ability or what the sentence defines it as ("..., where X is one plus the number of instant and sorcery spells you've cast this turn"). The source
 * is one permanent: `~`, "target <permanent>" ("another target creature you control") or "it". The engine's `createToken` of a `copyOf` with that count. Aggressive Biomancy
 * (CR 707.9b): ", except they have \"When ~ enters, it fights up to one target creature you don't control.\"": one quoted ability the copies have besides the ones they copy (the engine's
 * `copyOf.abilities`). Not read: a number (that is `token.copy`'s), "a token", "that's a copy", a copy of several permanents, another exception, a quoted ability without "they have".
 */
import { literal, map, optional, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrQuotedAbility, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';

type Bare = Omit<IrToken, 'span' | 'rule'>;

/** A triggered ability in quotes, the copies' own (CR 707.9b). */
const QUOTED: Parser<IrQuotedAbility> = (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false });

const COPY_SOURCE = satisfy(
  family<IrNoun>('noun', { only: ['noun.self', 'noun.target-permanent', 'noun.it'] }),
  (noun) => !noun.plural,
);

export const TOKEN_COPIES_X = defineRule<IrToken>({
  id: 'token.copies-x',
  family: 'token',
  leading: [],
  cites: ['CR 707.2 (Copying Objects)', 'CR 111.4 (Tokens)', 'CR 107.3c (Numbers and Symbols)'],
  examples: [
    'X tokens that are copies of another target creature you control',
    'X tokens that are copies of target creature',
    'X tokens that are copies of ~',
    // Aggressive Biomancy (CR 707.9b): the copies have one more ability.
    'X tokens that are copies of target creature you control, except they have "When ~ enters, it fights up to one target creature you don\'t control."',
    // Nacatl War-Pride (CR 508.4, 110.5b): the copies enter tapped and attacking, said of all of them after the source.
    'X tokens that are copies of it and that are tapped and attacking',
    'X tokens that are copies of ~ and that are tapped and attacking',
  ],
  rejects: [
    'X tokens that are copies of it and that are tapped',
    'X tokens that are copies of it and that are attacking',
    'X tokens that are copies of it and that are tapped and attacking a player',
    'X tokens that are copies of it and that are tapped and attacking, except they have haste',
    'two tokens that are copies of another target creature you control',
    'X token that is a copy of another target creature you control',
    'X tokens that are a copy of target creature',
    'x tokens that are copies of target creature',
    'X tokens that are copies of two target creatures',
    'X tokens that are copies of target creatures',
    'X tokens that are copies of target creature, except it has haste',
    'X tokens that are copies of target creature, except they have haste',
    'X tokens that are copies of target creature, except it has "When ~ enters, you gain 1 life."',
    'X tokens that are copies of that creature',
    'X Treasure tokens',
  ],
  parse: node<Bare, IrToken>(
    'token.copies-x',
    map(
      sequence(
        map(spanned(pattern(/X(?![\p{L}\p{N}])/u)), ({ span }): IrAmount => ({ kind: 'x', span })),
        pattern(/ tokens that are copies of /i),
        COPY_SOURCE,
        optional(
          map(sequence(literal(', except they have '), QUOTED), ([, quoted]) => quoted),
          null,
        ),
        optional(
          map(
            pattern(
              / and that are tapped and attacking(?![\p{L}\p{N}'’]|\s+(?:a|that|and|or)(?![\p{L}\p{N}]))/iu,
            ),
            () => true as const,
          ),
          null,
        ),
      ),
      ([count, , copyOf, quoted, attacking]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        ...(quoted === null ? {} : { copyAbilities: [quoted] }),
        ...(attacking === null ? {} : { tappedAndAttacking: true as const }),
      }),
    ),
    (b) => b,
  ),
});
