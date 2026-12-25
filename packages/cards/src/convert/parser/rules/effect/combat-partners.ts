/**
 * "Return all creatures blocking or blocked by target creature to their owner's hand" (Trial // Error). The lowering is `lower/combat-partners.ts`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.return-combat-partners';

/**
 * `effect.return-combat-partners`: every creature blocking or blocked by the target creature goes to its owner's hand (CR 509.1g, 509.1h, 608.2c). The target itself does not.
 * Not read: "blocking" or "blocked by" alone, another destination, a subject that is not a target creature.
 */
export const EFFECT_RETURN_COMBAT_PARTNERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 509.1g (Declare Blockers Step)', 'CR 509.1h (Declare Blockers Step)'],
  examples: [
    "return all creatures blocking or blocked by target creature to their owner's hand",
    "return all creatures blocking or blocked by target creature to their owners' hands",
  ],
  rejects: [
    "return all creatures blocking target creature to their owner's hand",
    "return all creatures blocked by target creature to their owner's hand",
    "return all creatures blocking or blocked by ~ to their owner's hand",
    'return all creatures blocking or blocked by target creature to the battlefield',
    "return all creatures blocking or blocked by target creature and it to their owner's hand",
    "return all creatures blocking or blocked by target creature to their owner's hand and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('return all creatures blocking or blocked by '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(/ to their (?:owner['’]s hand|owners['’] hands)(?![\p{L}\p{N}])(?!\s+and\b|,)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'returnCombatPartners', { objects }, span)],
      pos: r.pos,
    };
  },
});

export const COMBAT_PARTNERS_RULES = [EFFECT_RETURN_COMBAT_PARTNERS];
