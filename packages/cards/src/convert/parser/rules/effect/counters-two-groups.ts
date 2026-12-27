/**
 * `effect.add-counters-groups-other-and-self`: "Put a +1/+1 counter and a lifelink counter on that creature and a +1/+1 counter and a lifelink counter on ~" (Arwen, Mortal Queen;
 * CR 122.6, 122.1b, 608.2c, 115.1): several kinds of counter on the object an earlier instruction or a target names, and then several on the permanent itself. Each counter is its
 * own instruction, in the order written. "~" last, "a" or "an" before each counter, and a list of two or more on at least one side (one counter on each side is
 * `effect.add-counters-other-and-self`). Not read: a counted number, a third object, a trailing clause.
 */
import { literal, map, pattern, separatedBy1, sequence } from '../../combinators';
import type { IrCounterSpec, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { COUNTER_NAME } from './counters';
import { type Clauses, LIST_SEPARATOR, makeClause, operands } from './operands';

const ID = 'effect.add-counters-groups-other-and-self';

const item = map(
  spanned(sequence(pattern(/an? /i), pattern(COUNTER_NAME), literal(' counter'))),
  ({ value, span }): IrCounterSpec => ({
    kind: 'counterSpec',
    name: value[1][0].toLowerCase(),
    span,
    rule: ID,
  }),
);

export const EFFECT_ADD_COUNTERS_GROUPS_OTHER_AND_SELF = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 122.6 (Counters)',
    'CR 122.1b (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'put a +1/+1 counter and a lifelink counter on that creature and a +1/+1 counter and a lifelink counter on ~',
    'put a flying counter and a lifelink counter on target creature and a +1/+1 counter on ~',
    'put a +1/+1 counter on it and a +1/+1 counter and a vigilance counter on ~',
  ],
  rejects: [
    'put a +1/+1 counter on that creature and a +1/+1 counter on ~',
    'put a +1/+1 counter and a lifelink counter on that creature',
    'put a +1/+1 counter and a lifelink counter on that creature and a +1/+1 counter on target creature',
    'put two +1/+1 counters and a lifelink counter on that creature and a +1/+1 counter on ~',
    'put a +1/+1 counter and a lifelink counter on ~ and a +1/+1 counter on ~',
    'put a +1/+1 counter and a lifelink counter on each creature you control and a +1/+1 counter on ~',
    'put a +1/+1 counter and a lifelink counter on that creature and a +1/+1 counter on ~ and draw a card',
  ],
  parse: (ctx, pos) => {
    const items = separatedBy1(item, LIST_SEPARATOR);
    const r = sequence(
      literal('put '),
      items,
      literal(' on '),
      operands(['noun.it', 'noun.that-object', 'noun.target-permanent'], ID),
      literal(' and '),
      items,
      literal(' on '),
      operands(['noun.self'], ID),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, first, , other, , second, , self] = r.value;
    if (first.length + second.length < 3) return { ok: false };
    if (other.kind !== 'noun' || self.kind !== 'noun') return { ok: false };
    const span = { start: pos, end: r.pos };
    const put = (counters: readonly IrCounterSpec[], objects: IrNoun) =>
      counters.map((counter) =>
        makeClause(
          ID,
          'addCounters',
          { count: { kind: 'number', value: 1, span: counter.span }, counter, objects },
          span,
        ),
      );
    return {
      ok: true,
      value: [...put(first, other), ...put(second, self)],
      pos: r.pos,
    };
  },
});
