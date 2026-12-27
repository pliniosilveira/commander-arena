/**
 * Static rules of damage to opponents that is prevented: a token for each point (Hostility), or each opponent mills that many (The Mindskinner).
 */
import { literal, sequence } from '../../combinators';
import type { IrStatic, IrToken } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.prevent-spell-damage-create-tokens';

/**
 * `static.prevent-spell-damage-create-tokens`: "If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste
 * for each 1 damage prevented this way." (Hostility; CR 615.1, 615.5, 111.2, 102.2): the damage of every event whose source is a spell the controller controls and whose recipient is an
 * opponent is prevented, and the controller makes one token for each point. The engine's `preventDamageAround` with `dealtByYourSpellsToOpponents` and `perPrevented`. Not read: another
 * source or recipient, more than one token for each point, a token that is a copy or a predefined one, a trailing word.
 */
export const STATIC_PREVENT_SPELL_DAMAGE_CREATE_TOKENS = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 111.2 (Tokens)',
    'CR 102.2 (Players)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 1 damage prevented this way.',
  ],
  rejects: [
    'If a source you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 1 damage prevented this way.',
    'If a spell you control would deal damage to a player, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 1 damage prevented this way.',
    'If a spell you control would deal damage to an opponent, prevent that damage.',
    'If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 2 damage prevented this way.',
    'If a spell you control would deal damage to an opponent, prevent that damage. Create two 3/1 red Elemental Shaman creature tokens with haste for each 1 damage prevented this way.',
    'If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Elemental Shaman creature token with haste for each 1 damage prevented this way. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = spanned(
      literal(
        'if a spell you control would deal damage to an opponent, prevent that damage. create ',
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const r = sequence(
      family<IrToken>('token'),
      literal(' for each 1 damage prevented this way'),
      literal('.'),
    )(ctx, head.pos);
    if (!r.ok) return r;
    const [token] = r.value;
    const count = token.count;
    if (count.kind !== 'number' || count.value !== 1) return { ok: false, pos, expected: [] };
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', head.value.span, ID),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtByYourSpellsToOpponents',
            perPrevented: token,
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const MILL_ID = 'static.prevent-your-source-damage-mill';

/**
 * `static.prevent-your-source-damage-mill`: "If a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards." (The Mindskinner;
 * CR 615.1, 615.5, 701.17a, 109.4): every damage of a source the controller controls to an opponent is prevented, and each opponent mills that many cards. Not read: a spell, a player,
 * "you mill", more words.
 */
export const STATIC_PREVENT_SOURCE_DAMAGE_MILL = defineRule<IrStatic>({
  id: MILL_ID,
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 701.17a (Mill)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards.',
  ],
  rejects: [
    'If a source you control would deal damage to an opponent, prevent that damage.',
    'If a spell you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards.',
    'If a source you control would deal damage to a player, prevent that damage and each opponent mills that many cards.',
    'If a source you control would deal damage to an opponent, prevent that damage and that player mills that many cards.',
    'If a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      literal(
        'if a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards.',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        MILL_ID,
        subjectNoun('self', '~', r.value.span, MILL_ID),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtByYourSourcesToOpponents',
            millOpponents: true,
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PREVENT_TOKENS_STATIC_RULES = [
  STATIC_PREVENT_SPELL_DAMAGE_CREATE_TOKENS,
  STATIC_PREVENT_SOURCE_DAMAGE_MILL,
];
