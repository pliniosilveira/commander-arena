/**
 * Trigger rule of Regenerations Restored: "Whenever one or more time counters are removed from ~". The permanent itself, each time an instance of removing counters takes counters
 * off it (CR 122.1, 603.2), whoever removes them.
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.counters-removed-self';

/**
 * `trigger.counters-removed-self`: "one or more time counters are removed from ~", "one or more counters are removed from ~" (CR 122.1, 603.2: once for each instance of removing,
 * however many counters). Only ~ itself. Not read: a count other than "one or more", the singular ("a time counter is removed"), another permanent, "you remove", a missing subject.
 */
export const TRIGGER_COUNTERS_REMOVED_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['one'],
  cites: ['CR 122.1 (Counters)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'one or more time counters are removed from ~',
    'one or more +1/+1 counters are removed from ~',
    'one or more counters are removed from ~',
  ],
  rejects: [
    'a time counter is removed from ~',
    'one or more time counters are removed from',
    'one or more time counters are removed from another creature',
    'one or more time counters are removed from a creature you control',
    'one or more time counters is removed from ~',
    'one or more time counters are put on ~',
    'two or more time counters are removed from ~',
    'you remove one or more time counters from ~',
    'one or more time counters are removed from ~ and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /one or more (?:([+-]\d+\/[+-]\d+|[a-z]+) )?counters are removed from ~(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = r.value[1]?.toLowerCase();
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'countersTakenOff',
        subject: makeNoun(ID, { start: r.pos - 1, end: r.pos }, 'self', { raw: '~' }),
        ...(counter === undefined ? {} : { counter }),
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const COUNTERS_REMOVED_TRIGGER_RULES = [TRIGGER_COUNTERS_REMOVED_SELF].map(quietly);
