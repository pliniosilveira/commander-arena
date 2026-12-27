/**
 * Effect rules of the Bedecked Brokers deck (issue 171, group 2): the choice of a kind of counter. "Choose a counter on a permanent you control" (Aven Courier), "choose a kind of counter on a
 * creature you control" (Contractual Safeguard), "choose a kind of counter at random that ~ doesn't have on it from among flying, first strike, ..." (Crystalline Giant), and the sentence after
 * it, "put a counter of that kind on ~" (CR 122.1, 608.2d). The engine's `chooseCounterKind` and an `addCounters` with `counterKind` `chosen` (`rules/choose-counter-kind.ts`).
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause, operands, SELF_OR_PERMANENT_OPERANDS } from './operands';

const CHOOSE_ID = 'effect.choose-counter-kind';
const PUT_ID = 'effect.put-counter-of-chosen-kind';
const EACH_ID = 'effect.additional-counter-on-each';

/** What may follow the instruction on the same clause: a join says a second instruction, which is not read. */
const CLAUSE_END = pattern(/(?=\.|$)/u);

const nameArg = (name: string, rule: string, span: { start: number; end: number }): IrNameArg => ({
  kind: 'name',
  name,
  span,
  rule,
});

type Form =
  | { form: 'counterOnPermanent' | 'kindOnCreature' }
  | { form: 'random'; self: IrNoun; kinds: string }
  | { form: 'counterOnTarget'; on: IrNoun };

/**
 * `effect.choose-counter-kind`: "choose a counter on a permanent you control" (Aven Courier), "choose a kind of counter on a creature you control" (Contractual Safeguard) and "choose a kind of
 * counter at random that ~ doesn't have on it from among flying, first strike, ..., and +1/+1" (Crystalline Giant; CR 122.1, 608.2d). The kind is what the sentence after it names with "of that
 * kind". Not read: another group than "a permanent" or "a creature" you control, "a kind of counter" with no place, "at random" with another subject than `~` or no list, a trailing clause.
 */
export const EFFECT_CHOOSE_COUNTER_KIND = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'choose a counter on a permanent you control',
    'choose a kind of counter on a creature you control',
    'choose a counter on target permanent',
    "choose a kind of counter at random that ~ doesn't have on it from among flying, first strike, deathtouch, hexproof, lifelink, menace, reach, trample, vigilance, and +1/+1",
    "choose a kind of counter at random that ~ doesn't have on it from among flying and vigilance",
  ],
  rejects: [
    'choose a counter on a creature you control',
    'choose a kind of counter on a permanent you control',
    'choose a counter on a permanent an opponent controls',
    'choose a kind of counter',
    'choose a counter on a permanent you control and draw a card',
    "choose a kind of counter at random that target creature doesn't have on it from among flying and vigilance",
    "choose a kind of counter at random that ~ doesn't have on it",
    'choose a kind of counter at random that ~ has on it from among flying and vigilance',
  ],
  parse: (ctx, pos) => {
    const random = map(
      sequence(
        literal('a kind of counter at random that '),
        operands(['noun.self'], CHOOSE_ID),
        pattern(/ doesn['’]t have on it from among /iu),
        pattern(
          /[a-z+/0-9]+(?: [a-z+/0-9]+)*(?:, [a-z+/0-9]+(?: [a-z+/0-9]+)*)*(?:,? and [a-z+/0-9]+(?: [a-z+/0-9]+)*)?(?=\.|$)/iu,
        ),
      ),
      ([, self, , list]): Form => ({
        form: 'random',
        self: self as IrNoun,
        kinds: list[0].replace(/,? and /i, ', '),
      }),
    );
    const r = spanned(
      sequence(
        literal('choose '),
        choice<Form>(
          map(literal('a counter on a permanent you control'), () => ({
            form: 'counterOnPermanent' as const,
          })),
          map(literal('a kind of counter on a creature you control'), () => ({
            form: 'kindOnCreature' as const,
          })),
          // Ichormoon Gauntlet: the permanent is a target of the ability.
          map(
            sequence(literal('a counter on '), operands(SELF_OR_PERMANENT_OPERANDS, CHOOSE_ID)),
            ([, on]): Form => ({ form: 'counterOnTarget', on: on as IrNoun }),
          ),
          random,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const end = CLAUSE_END(ctx, r.pos);
    if (!end.ok) return end;
    const [, picked] = r.value.value;
    const span = r.value.span;
    const args: Record<string, IrNameArg | IrNoun> = {
      form: nameArg(picked.form, CHOOSE_ID, span),
    };
    if (picked.form === 'random') {
      args.kinds = nameArg(picked.kinds, CHOOSE_ID, span);
      args.self = picked.self;
    }
    if (picked.form === 'counterOnTarget') {
      if (picked.on.det !== 'target') return fail(ctx, pos);
      args.objects = picked.on;
    }
    return {
      ok: true,
      value: [makeClause(CHOOSE_ID, 'chooseCounterKind', args, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.put-counter-of-chosen-kind`: "put a counter of that kind on target permanent you control if it doesn't have a counter of that kind on it" (Aven Courier), "put a counter of that kind on each
 * other creature you control" (Contractual Safeguard) and "put a counter of that kind on ~" (Crystalline Giant): the kind the sentence before chose (CR 122.1, 608.2c). The engine refuses a
 * card where nothing before it chooses a kind. Not read: a number of counters, "the same number", a trailing clause.
 */
export const EFFECT_PUT_COUNTER_OF_CHOSEN_KIND = defineRule<Clauses>({
  id: PUT_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.6 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'put a counter of that kind on ~',
    "put a counter of that kind on target permanent you control if it doesn't have a counter of that kind on it",
    'put a counter of that kind on each other creature you control',
    'put a counter of that kind on target creature',
    'put an additional counter of that kind on that permanent',
  ],
  rejects: [
    'put two counters of that kind on ~',
    'put a counter of that kind on',
    'put a counter of that kind on ~ and draw a card',
    'put a counter of that kind on ~ if it has a counter of that kind on it',
    "put a counter of that kind on ~ if it doesn't have a +1/+1 counter on it",
    'put a +1/+1 counter on ~',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        choice(
          literal('put a counter of that kind on '),
          literal('put an additional counter of that kind on '),
        ),
        operands([...SELF_OR_PERMANENT_OPERANDS, 'noun.that-object'], PUT_ID),
        choice(
          map(pattern(/ if it doesn['’]t have a counter of that kind on it/iu), () => true),
          map(pattern(/(?=\.|$)/u), () => false),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const end = CLAUSE_END(ctx, r.pos);
    if (!end.ok) return end;
    const [, objects, lacking] = r.value.value;
    const span = r.value.span;
    return {
      ok: true,
      value: [
        makeClause(
          PUT_ID,
          'putCounterOfChosenKind',
          lacking ? { objects, ifLacking: nameArg('yes', PUT_ID, span) } : { objects },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.additional-counter-on-each`: "for each non-Saga permanent, choose a counter on it. You may put an additional counter of that kind on that permanent." (The Caves of
 * Androzani; CR 122.1, 608.2d): the engine's `addChosenCounters` of the permanents "each ..." names. Not read: the choice with no additional counter, a mandatory one, or a
 * counter of another kind.
 */
export const EFFECT_ADDITIONAL_COUNTER_ON_EACH = defineRule<Clauses>({
  id: EACH_ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'for each non-Saga permanent, choose a counter on it. You may put an additional counter of that kind on that permanent',
    'for each creature you control, choose a counter on it. You may put an additional counter of that kind on that creature',
  ],
  rejects: [
    'for each non-Saga permanent, choose a counter on it. Put an additional counter of that kind on that permanent',
    'for each non-Saga permanent, choose a counter on it',
    'for each player, choose a counter on it. You may put an additional counter of that kind on that permanent',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('for '),
        operands(['noun.each-permanent'], EACH_ID),
        pattern(
          /, choose a counter on it\. you may put an additional counter of that kind on that (?:permanent|creature)(?![\p{L}\p{N}])/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects] = r.value.value;
    const clause = makeClause(
      EACH_ID,
      'addChosenCounters',
      { objects: objects as IrNoun },
      r.value.span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const COUNTER_KIND_CHOICE_EFFECT_RULES = [
  EFFECT_CHOOSE_COUNTER_KIND,
  EFFECT_PUT_COUNTER_OF_CHOSEN_KIND,
  EFFECT_ADDITIONAL_COUNTER_ON_EACH,
];
