/**
 * Trigger rules of the last cards of the top 1,500 (group 6).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';

const COUNTERS_ID = 'trigger.you-counter-a-spell';

/**
 * `trigger.you-counter-a-spell`: "a spell or ability you control counters a spell" (Baral, Chief of Compliance; CR 701.6a, 603.2). Not read: another controller, "a spell" alone
 * as the counterer, an ability countered, "that spell", a trailing clause.
 */
export const TRIGGER_YOU_COUNTER_A_SPELL = defineRule<IrTrigger>({
  id: COUNTERS_ID,
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 701.6a (Counter)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['a spell or ability you control counters a spell'],
  rejects: [
    'a spell or ability an opponent controls counters a spell',
    'a spell you control counters a spell',
    'a spell or ability you control counters an ability',
    'a spell or ability you control counters a spell or ability',
    'a spell or ability you control counters a creature spell',
    'a spell or ability counters a spell',
    'a spell or ability you control counters',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /a spell or ability you control counters a spell(?![\p{L}\p{N}'’])(?!\s+(?:or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'countersSpell',
        args: {},
        span: { start: pos, end: r.pos },
        rule: COUNTERS_ID,
      },
      pos: r.pos,
    };
  },
});

export const TOP1500_G6_TRIGGER_RULES = [TRIGGER_YOU_COUNTER_A_SPELL].map(quietly);
