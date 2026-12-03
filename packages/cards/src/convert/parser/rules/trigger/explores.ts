/**
 * Trigger rule of the explore event (CR 701.44a, 603.2): `trigger.explores`, "a creature you control explores", with the card revealed ("explores a land card", "explores a
 * nonland card") when the words say so.
 */
import { choice, map, optional, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { triggerSubject } from './subjects';

const ID = 'trigger.explores';

/**
 * `trigger.explores`: "~ explores", "a creature you control explores", "another creature explores a land card" (CR 701.44a: the permanent's controller reveals the top card of their
 * library; CR 603.2: an ability that triggers when a permanent explores). The engine's `explores` trigger, with `revealed` `land` or `nonland` when the words name the card revealed.
 * "It" and the permanent are what the trigger is about. Not read: "explores twice", a card of another kind ("a creature card"), "explore" without "s", several permanents.
 */
export const TRIGGER_EXPLORES = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: ['CR 701.44a (Explore)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    '~ explores',
    'a creature you control explores',
    'another creature you control explores',
    'a creature you control explores a land card',
    'a creature you control explores a nonland card',
  ],
  rejects: [
    '~ explores twice',
    'a creature you control explores a creature card',
    'a creature you control explore',
    'creatures you control explore',
    'a creature you control explores a land',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject(ID),
      pattern(/ explores(?![\p{L}\p{N}])/iu),
      optional(
        choice(
          map(pattern(/ a land card(?![\p{L}\p{N}])/iu), () => 'land' as const),
          map(pattern(/ a nonland card(?![\p{L}\p{N}])/iu), () => 'nonland' as const),
        ),
        undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'explores',
        subject: r.value[0],
        ...(r.value[2] === undefined ? {} : { revealed: r.value[2] }),
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const EXPLORES_TRIGGER_RULES = [TRIGGER_EXPLORES] as const;
