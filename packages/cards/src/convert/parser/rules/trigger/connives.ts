/**
 * Trigger rule of the connive event (CR 701.50f, 603.2): `trigger.connives`, "a creature you control connives" and "~ connives".
 */
import { pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { triggerSubject } from './subjects';

const ID = 'trigger.connives';

/**
 * `trigger.connives`: "a creature you control connives", "~ connives", "another creature you control connives" (CR 701.50f: a permanent connives after the draw, the discard and the
 * counter of CR 701.50a are done, even if some or all of them were impossible; CR 603.2: an ability that triggers when a permanent connives). The engine's `connives` trigger; "it" in
 * the effect is the permanent that connived. Not read: "connive 2" and a number after the verb, "connive" without "s", several permanents, a player as the subject.
 */
export const TRIGGER_CONNIVES = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: ['CR 701.50f (Connive)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    '~ connives',
    'a creature you control connives',
    'another creature you control connives',
    'a Villain you control connives',
  ],
  rejects: [
    '~ connives 2',
    'a creature you control connive',
    'creatures you control connive',
    'a creature you control conniving',
    'a creature you control connives twice',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject(ID),
      pattern(/ connives(?![\p{L}\p{N}])(?! (?:\d|twice|and\b|then\b))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'connives',
        subject: r.value[0],
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const CONNIVES_TRIGGER_RULES = [TRIGGER_CONNIVES] as const;
