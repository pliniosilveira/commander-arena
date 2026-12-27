/**
 * `trigger.sacrifices-or-discards` (Tergrid, God of Fright; CR 603.2c, 701.21a, 701.9a, 110.4a): "an opponent sacrifices a nontoken permanent or discards a permanent card": the
 * cast trigger of `trigger.sacrifice` and a `discarded` trigger of the same player as a second event, which lower to one ability each, sharing the effect. Read before
 * `trigger.sacrifice`, which stops at "or". Not read: another player of the second event, another kind of card, "and".
 */
import { literal } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { makeNoun } from './subjects';

export const TRIGGER_SACRIFICES_OR_DISCARDS = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.sacrifices-or-discards',
    family: 'trigger',
    leading: ['you', 'an', 'a'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 701.21a (Sacrifice)',
      'CR 701.9a (Discard)',
      'CR 110.4a (Permanents)',
    ],
    examples: ['an opponent sacrifices a nontoken permanent or discards a permanent card'],
    rejects: [
      'an opponent sacrifices a nontoken permanent or discards a card',
      'an opponent sacrifices a nontoken permanent and discards a permanent card',
      'an opponent sacrifices a nontoken permanent',
    ],
    parse: (ctx, pos) => {
      const first = family<IrTrigger>('trigger', { only: ['trigger.sacrifice'] })(ctx, pos);
      if (!first.ok || first.value.actor === undefined) return first;
      const second = literal(' or discards a permanent card')(ctx, first.pos);
      if (!second.ok) return second;
      const card = makeNoun(
        'trigger.sacrifices-or-discards',
        { start: first.pos, end: second.pos },
        'a',
        { raw: 'permanent card', notTypes: ['instant', 'sorcery'] },
      );
      const discards: IrTrigger = {
        kind: 'trigger',
        event: 'discarded',
        actor: first.value.actor,
        subject: card,
        args: {},
        span: { start: pos, end: second.pos },
        rule: 'trigger.sacrifices-or-discards',
      };
      return {
        ok: true,
        value: {
          ...first.value,
          span: { start: pos, end: second.pos },
          rule: 'trigger.sacrifices-or-discards',
          alternatives: [discards],
        },
        pos: second.pos,
      };
    },
  }),
);

export const SACRIFICES_OR_DISCARDS_TRIGGER_RULES = [TRIGGER_SACRIFICES_OR_DISCARDS];
