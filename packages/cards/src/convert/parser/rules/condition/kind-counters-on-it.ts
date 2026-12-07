/**
 * The condition of the counters of one kind on "it" (Treasure Map, the From Cute to Brute deck, group D).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';

/**
 * `condition.there-are-kind-counters-on-it`: "there are three or more landmark counters on it" (Treasure Map; CR 122.1: the counters of one kind a permanent has; CR 608.2c: read as the
 * sentence is reached, after the counter an instruction before it put on). "It" is a pronoun for the binding pass, which names the permanent an earlier instruction of the text did
 * something to, or the permanent with the ability. The engine's `amountIs` of `countersOn` of that permanent with the kind. The same words with `~` are
 * `condition.there-are-counters-on-self`. Not read: "fewer", a number below two, a bare number, counters of no kind (`condition.there-are-counters-on-it`), another noun than "it", "~".
 */
export const CONDITION_THERE_ARE_KIND_COUNTERS_ON_IT = defineRule<IrCondition>({
  id: 'condition.there-are-kind-counters-on-it',
  family: 'condition',
  leading: ['there'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'there are three or more landmark counters on it',
    'there are 3 or more charge counters on it',
    'there are five or more +1/+1 counters on it',
  ],
  rejects: [
    'there are three or more landmark counters on it.',
    'there are three or more counters on it',
    'there are three landmark counters on it',
    'there are fewer than three landmark counters on it',
    'there are three or more landmark counters on ~',
    'there are three or more landmark counters on target creature',
    'there are three or more landmark counters',
    'there are three or more landmark counters on it and',
    'there are one or more landmark counters on it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('there are '),
        quantity,
        literal(' or more '),
        pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
        literal(' counters on it'),
        pattern(/(?![\p{L}\p{N}])/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, value, , kind] = r.value.value;
    const counter = kind[0].toLowerCase();
    if (value < 2 || counter === 'no') return fail(ctx, pos);
    const span = r.value.span;
    const of: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'condition.there-are-kind-counters-on-it',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'amountIs',
          amount: { kind: 'countersOn', of, counter, span },
          compare: { cmp: 'atLeast', value },
        },
        span,
        rule: 'condition.there-are-kind-counters-on-it',
      },
      pos: r.pos,
    };
  },
});

export const KIND_COUNTERS_ON_IT_CONDITION_RULES = [CONDITION_THERE_ARE_KIND_COUNTERS_ON_IT];
