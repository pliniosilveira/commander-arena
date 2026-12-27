/**
 * Trigger rule of the proliferate event (CR 701.34a, 603.2): `trigger.proliferate`, "you proliferate".
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { actorNoun } from './gisa-g2';

const ID = 'trigger.proliferate';

/**
 * `trigger.proliferate`: "you proliferate" (CR 701.34a: choosing permanents and players and giving them counters; CR 603.2: an ability that triggers when a player does, whatever
 * they chose). The engine's `proliferates`. Not read: another player, the past tense, "for the first time each turn".
 */
export const TRIGGER_PROLIFERATE = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 701.34a (Proliferate)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['you proliferate'],
  rejects: [
    'you proliferates',
    'you proliferated',
    'an opponent proliferates',
    'you proliferate or',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you proliferate(?![\p{L}\p{N}])(?!\s+(?:or|and|for)\b)/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'proliferates',
        actor: actorNoun(ID, 'you', pos),
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const PROLIFERATE_TRIGGER_RULES = [TRIGGER_PROLIFERATE] as const;
