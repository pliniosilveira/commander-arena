/**
 * Trigger rule of the card "Whenever a creature deals combat damage to ~, ..." (Vraska the Unseen, CR 120.3, 603.2, 113.7a): `trigger.creature-deals-damage-to-self`.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { objectSubject } from './subjects';

const ID = 'trigger.creature-deals-damage-to-self';

/**
 * `trigger.creature-deals-damage-to-self`: "a creature deals combat damage to ~", "a creature an opponent controls deals damage to ~" (CR 120.3, 603.2: it triggers once for each
 * creature that damages the permanent, in the moment the damage is dealt; CR 113.7a: the creature is read as it is, or as it last was when it is gone). The IR event is `dealtDamageBy`:
 * the subject is the creature that deals the damage (the object "that creature" of the body names) and the permanent damaged is `~` itself. The engine's `dealtDamage` of `this` with
 * the creature's filter in `by`. Not read: "another creature", "a source" (`trigger.source-deals-damage`), "~ deals damage to a creature" (another direction), noncombat damage, a
 * permanent damaged that is not `~`, damage to a player, a plural subject.
 */
export const TRIGGER_CREATURE_DEALS_DAMAGE_TO_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a', 'an'],
  cites: ['CR 120.3 (Damage)', 'CR 603.2 (Handling Triggered Abilities)', 'CR 113.7a (Abilities)'],
  examples: [
    'a creature deals combat damage to ~',
    'a creature deals damage to ~',
    'a creature an opponent controls deals combat damage to ~',
  ],
  rejects: [
    'another creature deals combat damage to ~',
    'a creature deals combat damage to you',
    'a creature deals noncombat damage to ~',
    'a creature deals combat damage to',
    'a creature deals combat damage to it',
    'a creature deals combat damage to equipped creature',
    'a creature deals combat damage to ~ and',
    'creatures deal combat damage to ~',
    'a creature deal combat damage to ~',
    '~ deals combat damage to a creature',
    'a source deals combat damage to ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Not "another creature deals damage to ~": the word says more than the engine's filter does.
      satisfy(objectSubject(ID), (n) => !n.other),
      pattern(/ deals (combat )?damage to ~(?![\p{L}\p{N}~])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, deals] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'dealtDamageBy',
        subject,
        ...(deals[1] === undefined ? {} : { combat: true as const }),
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const CREATURE_DEALS_DAMAGE_TO_SELF_TRIGGER_RULES = [
  TRIGGER_CREATURE_DEALS_DAMAGE_TO_SELF,
].map(quietly);
