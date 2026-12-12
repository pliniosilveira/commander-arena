/**
 * Trigger rule of the evolve event (CR 702.100b, 603.2): `trigger.evolves`, "~ evolves" and "a creature you control evolves".
 */
import { pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { triggerSubject } from './subjects';

const ID = 'trigger.evolves';

/**
 * `trigger.evolves`: "~ evolves", "a creature you control evolves", "another creature you control evolves" (CR 702.100b: a creature evolves when one or more +1/+1 counters are put on it as
 * a result of its evolve ability resolving; CR 603.2: an ability that triggers when a creature evolves). The engine's `evolves` trigger; "it" in the effect is the creature that evolved.
 * Not read: "evolve" without "s", "evolving", a number or "twice" after the verb, several creatures, a player as the subject.
 */
export const TRIGGER_EVOLVES = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: ['CR 702.100b (Evolve)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    '~ evolves',
    'a creature you control evolves',
    'another creature you control evolves',
    'a Mutant you control evolves',
  ],
  rejects: [
    '~ evolve',
    'a creature you control evolve',
    'creatures you control evolve',
    'a creature you control evolving',
    '~ evolves twice',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject(ID),
      pattern(/ evolves(?![\p{L}\p{N}])(?! (?:\d|twice|and\b|then\b))/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'evolves',
        subject: r.value[0],
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const EVOLVES_TRIGGER_RULES = [TRIGGER_EVOLVES] as const;
