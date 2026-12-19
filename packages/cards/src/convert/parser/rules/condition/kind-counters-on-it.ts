/**
 * The condition of the counters of one kind on "it" (Treasure Map, the From Cute to Brute deck, group D).
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { counted } from '../amount/count';
import { quantity } from '../amount/index';
import { NUMBER_WORDS } from '../amount/number-words';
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

/**
 * `condition.that-object-counters`: "that creature has three or more +1/+1 counters on it" (Hadana's Climb, CR 122.1, 608.2c): the counters of one kind the permanent an earlier instruction of the
 * text named has now, after the counter that instruction put on it ("Put a +1/+1 counter on target creature you control. Then if that creature has three or more +1/+1 counters on it, ..."). The
 * engine's `objectMatches` with a filter of `countersAtLeast`, in a `conditional` effect. Not read: "fewer", a number below two, a bare number, counters of no kind, "it" or a player or a card
 * for the subject, a plural, the past tense, "on them".
 */
export const CONDITION_THAT_OBJECT_COUNTERS = defineRule<IrCondition>({
  id: 'condition.that-object-counters',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'that creature has three or more +1/+1 counters on it',
    'that permanent has 2 or more charge counters on it',
    'that creature has five or more stun counters on it',
  ],
  rejects: [
    'that creature has three or more +1/+1 counters on it.',
    'that creature has three or more counters on it',
    'that creature has three +1/+1 counters on it',
    'that creature has three or fewer +1/+1 counters on it',
    'that creature has one or more +1/+1 counters on it',
    'that creature had three or more +1/+1 counters on it',
    'that card has three or more +1/+1 counters on it',
    'those creatures have three or more +1/+1 counters on them',
    'that creature has three or more +1/+1 counters',
    'that creature has three or more +1/+1 counters on it and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/that (creature|permanent) has /iu),
        quantity,
        literal(' or more '),
        pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
        literal(' counters on it'),
        pattern(/(?![\p{L}\p{N}])/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [lead, value, , kind] = r.value.value;
    const counter = kind[0].toLowerCase();
    if (value < 2 || counter === 'no') return fail(ctx, pos);
    const span = r.value.span;
    const that: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: `that ${(lead[1] ?? '').toLowerCase()}` },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 5 + (lead[1] ?? '').length },
      rule: 'condition.that-object-counters',
    };
    const filter: IrFilter = {
      countersAtLeast: { counter, count: value },
      raw: r.value.value[0][0],
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: that, filter },
        span,
        rule: 'condition.that-object-counters',
      },
      pos: r.pos,
    };
  },
});

const AMONG_ID = 'condition.there-are-counters-among';

/** The tens a number word of two words names ("twenty-five"); the units are `NUMBER_WORDS` one to nine. */
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** "twenty-five" (CR 107.1): a number of two words joined by a hyphen, 21 to 99 but the round tens; or a `quantity`. */
const NUMBER: Parser<number> = (ctx, pos) => {
  const m = pattern(/([a-z]+)-([a-z]+)(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (m.ok) {
    const tens = TENS.indexOf((m.value[1] ?? '').toLowerCase());
    const unit = (NUMBER_WORDS as readonly string[]).indexOf((m.value[2] ?? '').toLowerCase()) + 1;
    if (tens >= 0 && unit >= 1 && unit <= 9)
      return { ok: true, value: 20 + 10 * tens + unit, pos: m.pos };
    return fail(ctx, pos);
  }
  return quantity(ctx, pos);
};

/**
 * `condition.there-are-counters-among`: "there are twenty-five or more loyalty counters among Jaces you control" (Jace, Reality Sculptor; CR 122.1: the counters of one kind on the
 * permanents of a group, added together; CR 602.5b: as a restriction it is read as the ability is activated). The group is a plural phrase of permanents, as in a count. The engine's
 * `amountIs` of the `aggregate` total of the counters of that kind. Not read: "fewer", a number below two, a bare number, counters of no kind, "on" for "among", a group of no permanents.
 */
export const CONDITION_THERE_ARE_COUNTERS_AMONG = defineRule<IrCondition>({
  id: AMONG_ID,
  family: 'condition',
  leading: ['there'],
  cites: ['CR 122.1 (Counters)', 'CR 602.5b (Activating Activated Abilities)'],
  examples: [
    'there are twenty-five or more loyalty counters among Jaces you control',
    'there are five or more +1/+1 counters among creatures you control',
  ],
  rejects: [
    'there are twenty-five or more loyalty counters among Jaces you control.',
    'there are twenty or more counters among Jaces you control',
    'there are twenty-five loyalty counters among Jaces you control',
    'there are fewer than twenty-five loyalty counters among Jaces you control',
    'there are twenty-five or more loyalty counters on Jaces you control',
    'there are one or more loyalty counters among Jaces you control',
    'there are twenty-ten or more loyalty counters among Jaces you control',
    'there are twenty-five or more loyalty counters among',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('there are '),
        NUMBER,
        literal(' or more '),
        pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
        literal(' counters among '),
        counted(AMONG_ID, true),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, value, , kind, , of] = r.value.value;
    const counter = kind[0].toLowerCase();
    if (value < 2 || counter === 'no') return fail(ctx, pos);
    const span = r.value.span;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'amountIs',
          amount: { kind: 'countersOnGroup', of, counter, span },
          compare: { cmp: 'atLeast', value },
        },
        span,
        rule: AMONG_ID,
      },
      pos: r.pos,
    };
  },
});

export const KIND_COUNTERS_ON_IT_CONDITION_RULES = [
  CONDITION_THERE_ARE_KIND_COUNTERS_ON_IT,
  CONDITION_THAT_OBJECT_COUNTERS,
  CONDITION_THERE_ARE_COUNTERS_AMONG,
];
