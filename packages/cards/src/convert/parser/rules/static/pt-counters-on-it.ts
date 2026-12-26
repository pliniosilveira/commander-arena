/**
 * Static rule of Rose Tyler: "~ gets +1/+1 for each time counter on it." (CR 122.1, 613.4c, 611.3a). Said of the permanent itself, "it" is it, which `static.pt-counters-on-source`
 * reads as "on ~"; a group subject's "it" would be each creature affected, which is not read here.
 */
import { fail, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { staticOf } from './angels-words';

const ID = 'static.self-pt-counters-on-it';

export const STATIC_SELF_PT_COUNTERS_ON_IT = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: [],
  cites: ['CR 122.1 (Counters)', 'CR 613.4c (Interaction of Continuous Effects)'],
  examples: [
    '~ gets +1/+1 for each time counter on it.',
    '~ gets +1/+0 for each charge counter on it.',
  ],
  rejects: [
    '~ gets +1/+1 for each time counter on it',
    '~ gets +2/+2 for each time counter on it.',
    '~ gets -1/-1 for each time counter on it.',
    'Creatures you control get +1/+1 for each time counter on it.',
    'Equipped creature gets +1/+1 for each time counter on it.',
    '~ gets +1/+1 for each counter on it.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.self'] })),
      pattern(/ gets \+([01])\/\+([01]) for each (\+1\/\+1|[a-z]+) counter on it\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, m] = r.value;
    const power = m[1] === '1';
    const toughness = m[2] === '1';
    const counter = m[3] ?? '';
    if (!power && !toughness) return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        ID,
        subject,
        [{ kind: 'ptCountersOnSource', power, toughness, counter }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PT_COUNTERS_ON_IT_STATIC_RULES = [STATIC_SELF_PT_COUNTERS_ON_IT];
