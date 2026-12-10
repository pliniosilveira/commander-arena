/**
 * Effect rules of the Bedecked Brokers deck (issue 171, group 1): the kinds of counter. "For each kind of counter among/on <permanents or a target>, <something done with a counter of that kind>"
 * (Exotic Pets, Bribe Taker, Skyship Plunderer) and "put the same number of each kind of counter on that creature" (Denry Klin). The engine's `forEachCounterKind` (`rules/counter-kinds.ts`).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type ParseContext,
  pattern,
  sequence,
} from '../../combinators';
import type { IrArg, IrNameArg, IrNoun, IrNounList } from '../../ir/types';
import { counted } from '../amount/count';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause, operands } from './operands';

const ID = 'effect.for-each-counter-kind';

/** What may follow the instruction on the same clause: a join says a second instruction, which is not read. */
const CLAUSE_END = pattern(/(?=\.|$)/u);

/** The permanents whose kinds of counter are gone through: "among creatures you control", "on permanents you control" (battlefield permanents only). */
const GROUP = (rule: string) => (ctx: ParseContext, pos: number) => {
  const r = sequence(choice(literal('among '), literal('on ')), counted(rule, true))(ctx, pos);
  if (!r.ok) return r;
  const of = r.value[1];
  if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
    return fail(ctx, pos);
  }
  return { ok: true as const, value: of, pos: r.pos };
};

const nameArg = (name: string, rule: string, span: { start: number; end: number }): IrNameArg => ({
  kind: 'name',
  name,
  span,
  rule,
});

type Source = { of: IrNoun | null; target: IrNoun | null };
type Body = {
  body: 'putEither' | 'put' | 'putChoice' | 'give';
  on: IrNoun | IrNounList | null;
};

/**
 * `effect.for-each-counter-kind`: "for each kind of counter among creatures you control, put a counter of that kind on either of those tokens" (Exotic Pets), "for each kind of counter on
 * permanents you control, you may put your choice of a +1/+1 counter or a counter of that kind on ~" (Bribe Taker), "for each kind of counter on target permanent or player, give that permanent
 * or player another counter of that kind" (Skyship Plunderer; CR 122.1, 608.2c: each kind of counter the permanents or the player have, once, one after the other). The engine's
 * `forEachCounterKind`. Not read: "for each counter", another group than battlefield permanents, "a counter of that kind" on another object than `~`, the tokens of the instruction before
 * (the lowering checks), the plural "kinds", a join with a second instruction.
 */
export const EFFECT_FOR_EACH_COUNTER_KIND = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for', 'then'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each kind of counter among creatures you control, put a counter of that kind on either of those tokens',
    'for each kind of counter on permanents you control, you may put your choice of a +1/+1 counter or a counter of that kind on ~',
    'for each kind of counter on target permanent or player, give that permanent or player another counter of that kind',
    'for each kind of counter on permanents you control, put a counter of that kind on ~',
  ],
  rejects: [
    'for each counter among creatures you control, put a counter of that kind on either of those tokens',
    'for each kind of counter among creature cards in your graveyard, put a counter of that kind on ~',
    'for each kind of counter on target permanent or player, give that permanent or player a counter of that kind',
    'for each kind of counter on target permanent or player, give that permanent or player another counter of that kind and draw a card',
    'for each kind of counter on permanents you control, put a counter of that kind on target creature',
    'for each kind of counter on permanents you control, you may put your choice of a +1/+1 counter or a counter of that kind on it',
    'for each kind of counter on permanents you control',
    'for each kinds of counter on permanents you control, put a counter of that kind on ~',
    'put a counter of that kind on ~',
  ],
  parse: (ctx, pos) => {
    const head = spanned(
      sequence(
        optional(literal('then '), null),
        literal('for each kind of counter '),
        choice(
          map(GROUP(ID), (of): Source => ({ of, target: null })),
          map(
            sequence(
              literal('on '),
              family<IrNoun>('noun', { only: ['noun.permanent-or-opponent'] }),
            ),
            ([, noun]): Source => ({ of: null, target: noun }),
          ),
        ),
        literal(', '),
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, , source] = head.value.value;
    const bodyStart = head.pos;
    const put = (lead: string, withSelf: boolean) =>
      sequence(
        literal(lead),
        withSelf ? operands(['noun.self'], ID) : map(literal('either of those tokens'), () => null),
      );
    const body = choice<Body>(
      map(
        put('put a counter of that kind on ', false),
        (): Body => ({ body: 'putEither', on: null }),
      ),
      map(put('put a counter of that kind on ', true), ([, on]): Body => ({ body: 'put', on })),
      map(
        put('you may put your choice of a +1/+1 counter or a counter of that kind on ', true),
        ([, on]): Body => ({ body: 'putChoice', on }),
      ),
      map(
        literal('give that permanent or player another counter of that kind'),
        (): Body => ({ body: 'give', on: null }),
      ),
    )(ctx, bodyStart);
    if (!body.ok) return body;
    const end = CLAUSE_END(ctx, body.pos);
    if (!end.ok) return end;
    const span = { start: pos, end: body.pos };
    // "give that permanent or player" names the target the source read; the others read a group of permanents.
    if ((body.value.body === 'give') !== (source.target !== null)) return fail(ctx, pos);
    const args: Record<string, IrArg> = {
      body: nameArg(body.value.body, ID, span),
    };
    if (source.of !== null) args.group = source.of;
    if (source.target !== null) args.target = source.target;
    if (body.value.on !== null) args.objects = body.value.on;
    return { ok: true, value: [makeClause(ID, 'forEachCounterKind', args, span)], pos: body.pos };
  },
});

const SAME_ID = 'effect.put-same-number-each-kind';

/**
 * `effect.put-same-number-each-kind`: "put the same number of each kind of counter on that creature" (Denry Klin; CR 122.1, 122.6, 608.2c): for each kind of counter this permanent has, the creature the
 * trigger is about gets as many counters of that kind. The engine's `forEachCounterKind` over `~` with an `addCounters` of the amount `eachKindCount`. Not read: another object than the creature of the
 * trigger, "the same number and kind", "each kind of counter on" another permanent, a join with a second instruction.
 */
export const EFFECT_PUT_SAME_NUMBER_EACH_KIND = defineRule<Clauses>({
  id: SAME_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.6 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['put the same number of each kind of counter on that creature'],
  rejects: [
    'put the same number of each kind of counter on',
    'put the same number of each kind of counter on target creature',
    'put the same number of each kind of counter on that creature and draw a card',
    'put the same number and kind of counters on that creature',
    'put the same number of counters on that creature',
    'put the same number of each kind of counter on ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('put the same number of each kind of counter on '),
      operands(['noun.that-object'], SAME_ID),
    )(ctx, pos);
    if (!r.ok) return r;
    const end = CLAUSE_END(ctx, r.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: [
        makeClause(
          SAME_ID,
          'putSameNumberEachKind',
          { objects: r.value[1] },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const COUNTER_KINDS_EFFECT_RULES = [
  EFFECT_FOR_EACH_COUNTER_KIND,
  EFFECT_PUT_SAME_NUMBER_EACH_KIND,
];
