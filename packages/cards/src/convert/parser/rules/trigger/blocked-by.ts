/**
 * Trigger rule of the card "Whenever a creature blocks ~, ..." (Extraction Integrant, CR 509.3d, 603.2): `trigger.creature-blocks-self`.
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { objectSubject } from './subjects';

const ID = 'trigger.creature-blocks-self';

/**
 * `trigger.creature-blocks-self`: "a creature blocks ~", "a creature an opponent controls blocks ~" (CR 509.3d: it triggers once for each creature declared as a blocker of the
 * permanent, so two blockers are two occurrences, as "~ becomes blocked by a creature" does). The IR event is `blockedBy`: the subject is the blocker (the object "that creature"
 * of the body names) and the permanent blocked is `~` itself. The engine's `becomesBlockedBy` of `this` with the blocker's filter. Not read: "another creature", "~ blocks a
 * creature" (the other direction, CR 509.3b), a blocked permanent that is not `~`, a plural subject.
 */
export const TRIGGER_CREATURE_BLOCKS_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a', 'an'],
  cites: ['CR 509.3d (Declare Blockers Step)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'a creature blocks ~',
    'a creature an opponent controls blocks ~',
    'a creature you control blocks ~',
  ],
  rejects: [
    'another creature blocks ~',
    '~ blocks a creature',
    'a creature blocks',
    'a creature blocks it',
    'a creature blocks equipped creature',
    'creatures block ~',
    'a creature blocked ~',
    'a creature blocks ~ and draw a card',
    '~ blocks ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Not "another creature blocks ~": the word says more than the engine's filter does.
      satisfy(objectSubject(ID), (n) => !n.other),
      literal(' blocks ~'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'blockedBy',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const BLOCKED_BY_TRIGGER_RULES = [TRIGGER_CREATURE_BLOCKS_SELF].map(quietly);
