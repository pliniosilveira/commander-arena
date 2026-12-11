/**
 * The condition of a spell whose optional collect evidence was paid (CR 701.59c, 118.8): "if evidence was collected", read after the "if" of a sentence of a spell ("... If evidence
 * was collected, instead search your library for a creature or land card."). The engine reads it from the spell (`additionalCostPaid`, which `validateCard` ties to a face with the
 * optional collect evidence cost).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.evidence-collected`: "evidence was collected". Not read: the negative ("evidence wasn't collected"), "evidence was not collected", "you collected evidence" (a different
 * subject and tense, not the linked ability), "evidence is collected", a plural.
 */
export const CONDITION_EVIDENCE_COLLECTED = defineRule<IrCondition>({
  id: 'condition.evidence-collected',
  family: 'condition',
  leading: ['evidence'],
  cites: ['CR 701.59c (Collect Evidence)', 'CR 118.8 (Costs)', 'CR 607.1 (Linked Abilities)'],
  examples: ['evidence was collected', 'Evidence was collected'],
  rejects: [
    'evidence was not collected',
    "evidence wasn't collected",
    'evidence is collected',
    'evidence was collected this turn',
    'evidences were collected',
    'you collected evidence',
    'evidence',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/evidence was collected(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'additionalCostPaid' },
        span: { start: pos, end: r.pos },
        rule: 'condition.evidence-collected',
      },
      pos: r.pos,
    };
  },
});
