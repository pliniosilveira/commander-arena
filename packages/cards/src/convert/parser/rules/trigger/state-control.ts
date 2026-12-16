/**
 * State trigger on what the controller controls (CR 603.8): "When you control seven or more Thrulls, sacrifice ~." The state read is a
 * `condition.control-at-least` count, so the wording is the condition's and only the trigger's frame is new.
 */
import { fail } from '../../combinators';
import type { IrCondition, IrTrigger } from '../../ir/types';
import { defineRule, family } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.state-control`: "you control seven or more Thrulls", "you control three or more artifacts" (CR 603.8: a state trigger
 * triggers when a game state is true, once, and not again until it has left the stack; CR 109.4: you control them). The condition is
 * read for the controller with the permanent as the source. "you control no Islands" is the same count at zero. Not read: "if", "whenever" (those are events), fewer.
 */
export const TRIGGER_STATE_CONTROL = defineRule<IrTrigger>({
  id: 'trigger.state-control',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 603.8 (Handling Triggered Abilities)', 'CR 109.4 (Objects)'],
  examples: [
    'you control seven or more Thrulls',
    'you control three or more artifacts',
    'you control two or more other Merfolk',
    'you control no Islands',
  ],
  rejects: [
    'you control seven or more',
    'you control a Thrull',
    'you control seven Thrulls',
    'you control seven or fewer Thrulls',
    'an opponent controls seven or more Thrulls',
    'you control seven or more Thrulls and',
    'you control no',
  ],
  parse: (ctx, pos) => {
    const condition = family<IrCondition>('condition', {
      only: ['condition.control-at-least', 'condition.control-none'],
    })(ctx, pos);
    if (!condition.ok) return fail(ctx, pos);
    const span = { start: pos, end: condition.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'state',
        subject: makeNoun('trigger.state-control', span, 'self', { raw: '~' }),
        condition: condition.value,
        args: {},
        span,
        rule: 'trigger.state-control',
      },
      pos: condition.pos,
    };
  },
});
