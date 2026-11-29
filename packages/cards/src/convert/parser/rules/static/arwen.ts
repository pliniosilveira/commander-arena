/**
 * Static rule of the Elven Council deck (issue 98), creature group: "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s
 * toughness." (Arwen, Weaver of Hope), or "... equal to ~'s power and as a Mutant in addition to its other types." (Master Biomancer). The lowering is the one of `static.others-enter-with-counters` (`lower/angels.ts`).
 */
import { CREATURE_TYPES } from '@commander-arena/engine';
import { fail, literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.others-enter-with-counters-equal-to`: "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness." (CR 614.1c, 614.12,
 * 122.6: a replacement effect of a permanent on the battlefield for the permanents that enter; the amount is worked out as the permanent enters, from the permanent with the ability, so
 * a permanent that enters together with it does not see it, CR 614.12). With "and as a <creature type> in addition to its other types" (CR 614.1c, 205.1b: the permanent also enters as that
 * type, whatever the counters) after a power. The permanents are the same phrases as `static.others-enter-with-counters` reads, of the controller of the
 * permanent with the ability. Not read: "each other creature" of no controller, a counter that is not "additional", a plain number ("a number of" is the word of an amount), an
 * amount other than the power or the toughness of `~` (a type goes with the power only, as printed), a type that is not a creature type, "in addition to its other types" missing, and any word after the period.
 */
export const STATIC_OTHERS_ENTER_WITH_COUNTERS_EQUAL_TO = defineRule<IrStatic>({
  id: 'static.others-enter-with-counters-equal-to',
  family: 'static',
  leading: ['each', 'nontoken', 'token', 'creatures'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 208.1 (Power/Toughness)',
  ],
  examples: [
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness.",
    "Each other Elf you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Mutant in addition to its other types.",
    "Each other Elf you control enters with a number of additional +1/+1 counters on it equal to ~'s power.",
  ],
  rejects: [
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Mutant.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness and as a Mutant in addition to its other types.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Mutant in addition to its other types",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Mutant in addition to its other types and draws a card.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Mutant Wizard in addition to its other types.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s power and as a Land in addition to its other types.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness",
    "Each other creature enters with a number of additional +1/+1 counters on it equal to ~'s toughness.",
    "Each other creature an opponent controls enters with a number of additional +1/+1 counters on it equal to ~'s toughness.",
    "Each other creature you control enters with a number of +1/+1 counters on it equal to ~'s toughness.",
    "Each other creature you control enter with a number of additional +1/+1 counters on it equal to ~'s toughness.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to ~'s toughness and draws a card.",
    'Each other creature you control enters with a number of additional +1/+1 counters on it equal to the number of lands you control.',
    "Each other creature you control enters with a number of additional +1/+1 counters on them equal to ~'s toughness.",
    "Each other creature you control enters with a number of additional +1/+1 counters on it equal to that creature's toughness.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.others-enter-with-counters-equal-to';
    const subject = quiet(
      family<IrNoun>('noun', { only: ['noun.each-permanent', 'noun.plain-permanents'] }),
    )(ctx, pos);
    if (!subject.ok) return subject;
    const noun = subject.value;
    if (noun.filter.controller !== 'you') return fail(ctx, pos);
    const tail = sequence(
      pattern(
        noun.plural
          ? / enter with a number of additional /iu
          : / enters with a number of additional /iu,
      ),
      pattern(/([+-]\d+\/[+-]\d+|[a-z]+) counters(?![\p{L}\p{N}])/iu),
      literal(noun.plural ? ' on them ' : ' on it '),
      family<IrAmount>('amount', { only: ['amount.equal-to', 'amount.power-of'] }),
      optional(pattern(/ and as an? ([\p{Lu}][\p{L}]*) in addition to its other types/u), null),
      literal('.'),
    )(ctx, subject.pos);
    if (!tail.ok) return tail;
    const [, kind, , count, typed] = tail.value;
    // Only a number read from the permanent with the ability ("~'s toughness", "~'s power"): "that creature's" would be the one that enters, which has no value to read yet.
    if ((count.kind !== 'toughnessOf' && count.kind !== 'powerOf') || count.of.det !== 'self') {
      return fail(ctx, pos);
    }
    // "and as a Mutant in addition to its other types" is read after a power only (Master Biomancer); the word is a creature type, which the lowering checks.
    const addSubtype = typed === null ? undefined : typed[1];
    if (
      addSubtype !== undefined &&
      (count.kind !== 'powerOf' || !CREATURE_TYPES.includes(addSubtype))
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: staticOf(
        id,
        noun,
        [
          {
            kind: 'othersEnterWithCounters',
            counter: (kind[1] ?? '').toLowerCase(),
            count,
            ...(addSubtype === undefined ? {} : { addSubtype }),
          },
        ],
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

/**
 * `static.others-enter-with-x-counters`: "Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~." (Bloodspore
 * Thrinax; CR 614.1c, 614.12, 122.1, 122.6, 107.3c: a replacement effect of a permanent on the battlefield for the permanents that enter; X is worked out as the permanent enters, from the
 * counters of the permanent with the ability, so a permanent that enters together with it does not see them). The permanents are the same phrases as
 * `static.others-enter-with-counters` reads, of the controller of the permanent with the ability. Not read: "each other creature" of no controller, a counter that is not "additional",
 * a plain number for X, an amount that is not a number of counters on `~`, and any word after the period.
 */
export const STATIC_OTHERS_ENTER_WITH_X_COUNTERS = defineRule<IrStatic>({
  id: 'static.others-enter-with-x-counters',
  family: 'static',
  leading: ['each', 'nontoken', 'token', 'creatures'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.1 (Counters)',
    'CR 122.6 (Counters)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other Elf you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other creature you control enters with an additional X -1/-1 counters on it, where X is the number of -1/-1 counters on ~.',
  ],
  rejects: [
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~',
    'Each other creature enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other creature an opponent controls enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other creature you control enters with X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other creature you control enters with an additional X +1/+1 counters on it.',
    'Each other creature you control enter with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~.',
    'Each other creature you control enters with an additional X +1/+1 counters on them, where X is the number of +1/+1 counters on ~.',
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is 3.',
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on ~ and draws a card.',
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of +1/+1 counters on that creature.',
    'Each other creature you control enters with an additional X +1/+1 counters on it, where X is the number of creatures you control.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.others-enter-with-x-counters';
    const subject = quiet(
      family<IrNoun>('noun', { only: ['noun.each-permanent', 'noun.plain-permanents'] }),
    )(ctx, pos);
    if (!subject.ok) return subject;
    const noun = subject.value;
    if (noun.filter.controller !== 'you') return fail(ctx, pos);
    const tail = sequence(
      pattern(noun.plural ? / enter with an additional X /iu : / enters with an additional X /iu),
      pattern(/([+-]\d+\/[+-]\d+|[a-z]+) counters(?![\p{L}\p{N}])/iu),
      literal(noun.plural ? ' on them, ' : ' on it, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('.'),
    )(ctx, subject.pos);
    if (!tail.ok) return tail;
    const [, kind, , count] = tail.value;
    // Only a number of counters on the permanent with the ability ("on ~"): "on that creature" would be the one that enters, which has no counters to read yet.
    if (count.kind !== 'countersOn' || count.of.det !== 'self') return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        id,
        noun,
        [{ kind: 'othersEnterWithCounters', counter: (kind[1] ?? '').toLowerCase(), count }],
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

export const ARWEN_STATIC_RULES = [
  STATIC_OTHERS_ENTER_WITH_COUNTERS_EQUAL_TO,
  STATIC_OTHERS_ENTER_WITH_X_COUNTERS,
].map(quietly);
