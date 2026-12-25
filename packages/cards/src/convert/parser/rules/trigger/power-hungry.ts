/**
 * Trigger rule of Widespread Panic (issue 241): "a spell or ability causes its controller to shuffle their library" (CR 603.2, 701.24).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';

const ID = 'trigger.own-shuffle';

export const TRIGGER_OWN_SHUFFLE = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 603.2 (Handling Triggered Abilities)', 'CR 701.24 (Shuffle)'],
  examples: ['a spell or ability causes its controller to shuffle their library'],
  rejects: [
    'a spell or ability causes a player to shuffle their library',
    'a spell or ability an opponent controls causes its controller to shuffle their library',
    'a spell causes its controller to shuffle their library',
    'a player shuffles their library',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `a spell or ability causes its controller to shuffle their library${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'ownShuffle',
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const POWER_HUNGRY_TRIGGER_RULES = [TRIGGER_OWN_SHUFFLE].map(quietly);
