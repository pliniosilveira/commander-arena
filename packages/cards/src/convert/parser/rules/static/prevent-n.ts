/**
 * Static rule of Heart-Shaped Herb: a fixed number of the damage a source of the opponents would deal to the controller is prevented.
 */
import { literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';
import type { StaticUnit } from './grants';

/**
 * `static.prevent-n-from-opponent-source`: "If a source an opponent controls would deal damage to you, prevent 1 of that damage." (Heart-Shaped Herb; CR 615.1, 120.3, 609.7, 604.1): of
 * the damage of every event whose recipient is the controller as a player and whose source is a source an opponent of the controller controls (any object, a spell or an ability too),
 * the number of points named is prevented, or all of it when it is less. The engine's `preventDamageAround` with `dealtToYouOnly`, `sources` and `prevent`. Not read: "all but",
 * "half", "of that damage" left out, another recipient ("or a planeswalker you control"), a source of no controller named or "you control", "this turn", a trailing word.
 */
export const STATIC_PREVENT_N_FROM_OPPONENT_SOURCE = defineRule<IrStatic>({
  id: 'static.prevent-n-from-opponent-source',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 120.3 (Damage)',
    'CR 609.7 (Sources of Damage)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a source an opponent controls would deal damage to you, prevent 1 of that damage.',
    'If a source an opponent controls would deal damage to you, prevent 2 of that damage.',
  ],
  rejects: [
    'If a source an opponent controls would deal damage to you, prevent 1 of that damage',
    'If a source an opponent controls would deal damage to you, prevent 0 of that damage.',
    'If a source an opponent controls would deal damage to you, prevent all but 1 of that damage.',
    'If a source an opponent controls would deal damage to you, prevent 1 damage.',
    'If a source would deal damage to you, prevent 1 of that damage.',
    'If a source you control would deal damage to you, prevent 1 of that damage.',
    'If a source an opponent controls would deal damage to you or a planeswalker you control, prevent 1 of that damage.',
    'If a source an opponent controls would deal damage to you, prevent 1 of that damage this turn.',
    'If a source an opponent controls would deal damage to you, prevent 1 of that damage. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.prevent-n-from-opponent-source';
    const r = sequence(
      spanned(
        sequence(
          literal('if a source an opponent controls would deal damage to you, prevent '),
          pattern(/([1-9]\d*)(?![\p{L}\p{N}])/u),
          literal(' of that damage'),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [found] = r.value;
    const [, count] = found.value;
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', found.span, id),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtToYouOnly',
            prevent: Number(count[1]),
            sources: { raw: 'source an opponent controls', controller: 'opponent' },
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * "if a creature would deal combat damage to you, prevent 1 of that damage" (Thunderstaff; CR 615.1, 510.2, 609.7): the same prevention for the combat damage of creatures, whoever
 * controls them. A unit of `static.conditional-prefix` (no period), and with its period the whole line.
 */
export const PREVENT_CREATURE_COMBAT_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = spanned(
    sequence(
      literal('if a creature would deal combat damage to you, prevent '),
      pattern(/([1-9]\d*)(?![\p{L}\p{N}])/u),
      literal(' of that damage'),
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const [, count] = r.value.value;
  return {
    ok: true,
    value: {
      noun: subjectNoun('self', '~', r.value.span, 'static.prevent-n-from-creature'),
      effects: [
        {
          kind: 'preventDamageAround',
          scope: 'combat',
          events: 'dealtToYouOnly',
          prevent: Number(count[1]),
          sources: { types: ['creature'], raw: 'creature' },
        },
      ],
    },
    pos: r.pos,
  };
};

export const STATIC_PREVENT_N_FROM_CREATURE = defineRule<IrStatic>({
  id: 'static.prevent-n-from-creature',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 510.2 (Combat Damage Step)',
    'CR 609.7 (Sources of Damage)',
  ],
  examples: ['If a creature would deal combat damage to you, prevent 1 of that damage.'],
  rejects: [
    'If a creature would deal damage to you, prevent 1 of that damage.',
    'If a creature would deal combat damage to you or a planeswalker you control, prevent 1 of that damage.',
    'If a creature you control would deal combat damage to you, prevent 1 of that damage.',
    'If a creature would deal combat damage to you, prevent 0 of that damage.',
    'If a creature would deal combat damage to you, prevent all but 1 of that damage.',
    'If a creature would deal combat damage to you, prevent 1 of that damage',
  ],
  parse: (ctx, pos) => {
    const r = sequence(PREVENT_CREATURE_COMBAT_UNIT, literal('.'))(ctx, pos);
    if (!r.ok) return r;
    const [unit] = r.value;
    return {
      ok: true,
      value: staticOf('static.prevent-n-from-creature', unit.noun, unit.effects, pos, r.pos),
      pos: r.pos,
    };
  },
});

export const PREVENT_N_STATIC_RULES = [
  quietly(STATIC_PREVENT_N_FROM_OPPONENT_SOURCE),
  quietly(STATIC_PREVENT_N_FROM_CREATURE),
];
