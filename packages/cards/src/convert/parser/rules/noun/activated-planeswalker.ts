/** "Target planeswalker that was activated this turn or tapped creature" (Cut Short; CR 115.1, 602.2, 606.1): one target of two kinds. */
import { literal } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'noun.target-activated-planeswalker-or-tapped-creature';
const WORDS = 'target planeswalker that was activated this turn or tapped creature';

export const NOUN_ACTIVATED_PLANESWALKER_OR_TAPPED_CREATURE = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 602.2 (Activating Abilities)', 'CR 606.1 (Loyalty Abilities)'],
  examples: [WORDS],
  rejects: [
    'target planeswalker that was activated this turn',
    'target planeswalker that was activated or tapped creature',
    'target creature that was activated this turn or tapped planeswalker',
    'target planeswalker that was activated this turn or untapped creature',
  ],
  parse: (ctx, pos) => {
    const r = literal(WORDS)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: {
          anyOf: [
            { types: ['planeswalker'], activatedThisTurn: true, raw: 'activated planeswalker' },
            { types: ['creature'], tapped: true, raw: 'tapped creature' },
          ],
          raw: 'planeswalker that was activated this turn or tapped creature',
        },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
