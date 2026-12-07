/**
 * Effect rules of Ashling, the Limitless: "The token gains haste until end of turn." and "At the beginning of your next end step, sacrifice it unless you pay {W}{U}{B}{R}{G}." after
 * "Whenever you sacrifice a nontoken Elemental, create a token that's a copy of it."
 */
import { fail, pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { gainParser } from './gain';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.gain-keyword-the-token`: "The token gains haste until end of turn." (CR 611.2a, 613.1f, 111.2, 400.7j): the one token the instruction before made gains keywords until end of
 * turn, as `effect.gain-keyword` reads of "that token". The subject is `noun.the-token`, bound like "that token" to the token of the sentence before. Not read: the plural, a duration that
 * is not the end of the turn, a verb that does not agree, another subject.
 */
export const EFFECT_GAIN_KEYWORD_THE_TOKEN = defineRule<Clauses>({
  id: 'effect.gain-keyword-the-token',
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 111.2 (Tokens)',
    'CR 400.7 (General)',
  ],
  examples: [
    'the token gains haste until end of turn',
    'The token gains haste until end of turn',
    'the token gains flying and trample until end of turn',
  ],
  rejects: [
    'the token gains haste',
    'the token gains haste until your next turn',
    'the token gain haste until end of turn',
    'the tokens gain haste until end of turn',
    'the creature gains haste until end of turn',
    'the token gains haste until end of turn and draw a card',
    'the token created this way gains haste until end of turn',
  ],
  parse: gainParser('effect.gain-keyword-the-token', ['noun.the-token'], false),
});

/**
 * `effect.sacrifice-made-unless-pays`: "sacrifice it unless you pay {W}{U}{B}{R}{G}" (CR 118.12a, 701.21a, 603.7c): the instruction of a delayed sentence ("At the beginning of your
 * next end step, ...") about the tokens the instruction before it made: its controller pays the mana cost or sacrifices them. The engine's `unlessPays` of the controller with a
 * `sacrifice` of `moved`; the lowering checks that the instruction before made the tokens, so "it" is never another object. Satya, Aetherflux Genius (CR 107.14, 118.12a, 608.2c):
 * "sacrifice that token unless you pay an amount of {E} equal to its mana value", the energy cost worked out from the token as the delayed ability resolves (the `energyAmount` of
 * the `manaValueOf` the token), or "{E}{E}". Not read: another object than "it" or "that token", a payer other than "you", a cost that is not mana or energy, another amount, "if",
 * another verb. Gateway Plaza (CR 118.12a, 701.21a, 603.2): "When ~ enters, sacrifice it unless you pay {1}", "it" the permanent itself (the lowering reads it as `this` only as the first
 * instruction of a trigger about the permanent itself).
 */
export const EFFECT_SACRIFICE_MADE_UNLESS_PAYS = defineRule<Clauses>({
  id: 'effect.sacrifice-made-unless-pays',
  family: 'effect',
  leading: ['sacrifice'],
  cites: [
    'CR 118.12a (Costs)',
    'CR 701.21a (Sacrifice)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 400.7j (General)',
  ],
  examples: [
    'sacrifice it unless you pay {W}{U}{B}{R}{G}',
    'Sacrifice it unless you pay {2}',
    'sacrifice it unless you pay {R}{R}',
    // Satya, Aetherflux Genius (CR 107.14, 608.2c): energy, a number of it worked out from the token.
    'sacrifice that token unless you pay an amount of {E} equal to its mana value',
    'sacrifice it unless you pay an amount of {E} equal to its mana value',
    'sacrifice that token unless you pay {E}{E}',
    'Sacrifice that token unless you pay {3}',
    // Gateway Plaza (CR 118.12a, 701.21a, 603.2): "it" the permanent itself, where the lowering finds the trigger is about it.
    'sacrifice it unless you pay {1}',
  ],
  rejects: [
    'sacrifice that token unless you pay an amount of {E} equal to its power',
    "sacrifice that token unless you pay an amount of {E} equal to that creature's mana value",
    'sacrifice that token unless you pay an amount of {E}',
    'sacrifice that token unless you pay an amount of {1} equal to its mana value',
    'sacrifice those tokens unless you pay {E}{E}',
    'sacrifice that creature unless you pay {E}{E}',
    'sacrifice that token unless you pay an amount of {E} equal to its mana value and draw a card',
    'sacrifice it',
    'sacrifice them unless you pay {2}',
    'sacrifice ~ unless you pay {2}',
    'sacrifice it unless that player pays {2}',
    'sacrifice it unless they pay {2}',
    'sacrifice it unless you pay 2 life',
    'sacrifice it unless you pay {X}',
    'sacrifice it unless you pay {W/U}',
    'sacrifice it unless you pay',
    'sacrifice it if you pay {2}',
    'sacrifice it unless you pay {2} and draw a card',
    'sacrifice target creature unless you pay {2}',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.sacrifice-made-unless-pays';
    const head = pattern(/sacrifice (?:it|that token) unless you pay /iu)(ctx, pos);
    if (!head.ok) return head;
    // "it" (not "that token") may also be the permanent itself in "When ~ enters, sacrifice it unless you pay {1}" (Gateway Plaza): the lowering decides.
    const viaIt = /^sacrifice it /iu.test(ctx.text.slice(pos));
    // Satya, Aetherflux Genius (CR 107.14, 608.2c): "an amount of {E} equal to its mana value", "its" being the token the sentence is about.
    const amount = spanned(pattern(/an amount of \{E\} equal to its mana value/iu))(ctx, head.pos);
    const r = amount.ok
      ? null
      : spanned(family<IrCost>('cost', { only: ['cost.mana', 'cost.energy'] }))(ctx, head.pos);
    const end = amount.ok ? amount.pos : r?.ok === true ? r.pos : null;
    if (end === null) return fail(ctx, pos);
    // The instruction ends the sentence: another clause after it is not this rule's.
    if (!/^(?:\.|$)/u.test(ctx.text.slice(end))) return fail(ctx, pos);
    const span = { start: pos, end };
    if (amount.ok) {
      return {
        ok: true,
        value: [
          makeClause(
            id,
            'sacrificeMadeUnlessPays',
            { energyOfManaValue: { kind: 'flag', value: true, span: amount.value.span, rule: id } },
            span,
          ),
        ],
        pos: end,
      };
    }
    if (r === null || !r.ok) return fail(ctx, pos);
    const cost = r.value.value;
    // A mana cost with numbers and colored symbols only (an {X} or a hybrid symbol is another cost), or energy.
    if (
      cost.kind !== 'energy' &&
      (cost.kind !== 'mana' || cost.symbols.some((symbol) => !/^(\d+|[WUBRGC])$/u.test(symbol)))
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'sacrificeMadeUnlessPays',
          {
            cost: { kind: 'costList', costs: [cost], span, rule: id },
            ...(viaIt ? { viaIt: { kind: 'flag', value: true, span, rule: id } } : {}),
          },
          span,
        ),
      ],
      pos: end,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const THE_TOKEN_EFFECT_RULES = [
  quietly(EFFECT_GAIN_KEYWORD_THE_TOKEN),
  quietly(EFFECT_SACRIFICE_MADE_UNLESS_PAYS),
];
