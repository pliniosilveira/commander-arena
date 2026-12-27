/**
 * `token.land-named`: "a tapped Planet land token named New Planet with \"{T}: Add one mana of any color.\"" (Stable Wormhole; CR 111.4, 111.3, 205.3i, 110.5b): one land token with
 * the nonbasic land type the effect names, the name it gives and the one ability in its quotes, created tapped when "tapped" is written. A land has no color (CR 105.2c, 111.3: a
 * token has the colors the effect gives it, here none). Only a nonbasic land type is read: a basic land type would give the token an intrinsic mana ability (CR 305.6). Not read: a
 * count above one, a basic land type, no name, no quotes, a keyword, another card type or a second ability.
 */
import { BASIC_LAND_TYPES, LAND_TYPES } from '@commander-arena/engine';
import { literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrToken } from '../../ir/types';
import { defineRule, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';

type Bare = Omit<IrToken, 'span' | 'rule'>;

const NONBASIC = new Set<string>(LAND_TYPES.filter((t) => !Object.hasOwn(BASIC_LAND_TYPES, t)));

const ID = 'token.land-named';

export const TOKEN_LAND_NAMED = defineRule<IrToken>({
  id: ID,
  family: 'token',
  leading: ['a'],
  cites: [
    'CR 111.4 (Tokens)',
    'CR 111.3 (Tokens)',
    'CR 205.3i (Subtypes)',
    'CR 110.5b (Permanents)',
    'CR 305.6 (Lands)',
  ],
  examples: [
    'a tapped Planet land token named New Planet with "{T}: Add one mana of any color."',
    'a Planet land token named New Planet with "{T}: Add one mana of any color."',
    'a tapped Desert land token named Dune with "{T}: Add {C}."',
  ],
  rejects: [
    'two tapped Planet land tokens named New Planet with "{T}: Add one mana of any color."',
    'a tapped Forest land token named New Planet with "{T}: Add one mana of any color."',
    'a tapped Planet land token with "{T}: Add one mana of any color."',
    'a tapped Planet land token named New Planet',
    'a tapped Bear land token named New Planet with "{T}: Add one mana of any color."',
    'a tapped green Planet land token named New Planet with "{T}: Add one mana of any color."',
    'a tapped Planet artifact token named New Planet with "{T}: Add one mana of any color."',
  ],
  parse: node<Bare, IrToken>(
    ID,
    map(
      sequence(
        map(spanned(pattern(/a /iu)), ({ span }): IrAmount => ({ kind: 'number', value: 1, span })),
        optional(
          map(literal('tapped '), () => true as const),
          null,
        ),
        satisfy(
          map(pattern(/([A-Z][\p{L}'’-]*) land token named /u), (m) => m[1] ?? ''),
          (type) => NONBASIC.has(type),
        ),
        pattern(/[A-Z][\p{L}'’-]*(?:(?: (?:of|the|de|la|in|on))* [A-Z][\p{L}'’-]*)*/u),
        literal(' with '),
        (ctx, pos) => readQuotedAbility(ctx, pos, { mana: true }),
      ),
      ([count, tapped, subtype, named, , quoted]): Bare => ({
        kind: 'token',
        count,
        colors: [],
        types: ['land'],
        subtypes: [subtype],
        named: named[0],
        ...(tapped === null ? {} : { tapped }),
        abilities: [quoted],
      }),
    ),
    (b) => b,
  ),
});

const EVERY_ID = 'token.land-every-basic-type';

/**
 * `token.land-every-basic-type`: "a tapped colorless land token named Everywhere that is every basic land type." (Overlord of the Hauntwoods; CR 111.4, 111.3, 205.3i, 305.6, 110.5b): one
 * colorless land token with the name the effect gives and the five basic land types, each of which gives it the mana ability of that type (CR 305.6); no basic supertype. Not read: a count
 * above one, another color, another card type, fewer types, "every land type", abilities in quotes.
 */
export const TOKEN_LAND_EVERY_BASIC_TYPE = defineRule<IrToken>({
  id: EVERY_ID,
  family: 'token',
  leading: ['a'],
  cites: [
    'CR 111.4 (Tokens)',
    'CR 111.3 (Tokens)',
    'CR 205.3i (Subtypes)',
    'CR 110.5b (Permanents)',
    'CR 305.6 (Lands)',
  ],
  examples: [
    'a tapped colorless land token named Everywhere that is every basic land type',
    'a colorless land token named Everywhere that is every basic land type',
  ],
  rejects: [
    'two tapped colorless land tokens named Everywhere that are every basic land type',
    'a tapped green land token named Everywhere that is every basic land type',
    'a tapped colorless land token that is every basic land type',
    'a tapped colorless land token named Everywhere that is every land type',
    'a tapped colorless artifact token named Everywhere that is every basic land type',
    'a tapped colorless land token named Everywhere that is a Forest',
  ],
  parse: node<Bare, IrToken>(
    EVERY_ID,
    map(
      sequence(
        map(spanned(pattern(/a /iu)), ({ span }): IrAmount => ({ kind: 'number', value: 1, span })),
        optional(
          map(literal('tapped '), () => true as const),
          null,
        ),
        literal('colorless land token named '),
        pattern(/[A-Z][\p{L}'’-]*(?:(?: (?:of|the|de|la|in|on))* [A-Z][\p{L}'’-]*)*/u),
        literal(' that is every basic land type'),
      ),
      ([count, tapped, , named]): Bare => ({
        kind: 'token',
        count,
        colors: [],
        types: ['land'],
        subtypes: Object.keys(BASIC_LAND_TYPES),
        named: named[0],
        ...(tapped === null ? {} : { tapped }),
        abilities: [],
      }),
    ),
    (b) => b,
  ),
});

export const LAND_NAMED_TOKEN_RULES = [TOKEN_LAND_NAMED, TOKEN_LAND_EVERY_BASIC_TYPE];
