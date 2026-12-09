/**
 * Trigger rule of the fight event (CR 701.14a, 603.2): `trigger.fights`, "a creature you control fights" (Foe-Razer Regent).
 */
import { pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { triggerSubject } from './subjects';

const ID = 'trigger.fights';

/**
 * `trigger.fights`: "~ fights", "a creature you control fights", "another creature fights" (CR 701.14a: each of two creatures deals damage equal to its power to the other; CR 603.2: an
 * ability that triggers when a creature fights). The engine's `fights` trigger: once for each of the two creatures that fought that the subject names, so two creatures you control that fight each
 * other trigger it twice. "It" is the creature that fought. Not read: "fights a creature", "fights target creature", "fight" without "s", several creatures ("creatures you control fight").
 */
export const TRIGGER_FIGHTS = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: ['CR 701.14a (Fight)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['~ fights', 'a creature you control fights', 'another creature you control fights'],
  rejects: [
    '~ fights a creature',
    'a creature you control fights a creature you do not control',
    'a creature you control fight',
    'creatures you control fight',
    'a creature you control fights twice',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject(ID),
      pattern(/ fights(?![\p{L}\p{N}])(?! (?:a|an|another|target|each|it|that|twice)\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'fights',
        subject: r.value[0],
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const FIGHTS_TRIGGER_RULES = [TRIGGER_FIGHTS] as const;
