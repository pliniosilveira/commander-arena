/**
 * Condition of a permanent a delayed ability has just returned (Phelia, Exuberant Shepherd; CR 603.7, 110.2a, 400.7j): "it entered under your control". Only read once the
 * binding pass has folded its sentence into the delayed return before it (`ir/fold-token.ts`); anywhere else the lowering refuses it.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

export const CONDITION_IT_ENTERED_UNDER_YOUR_CONTROL = defineRule<IrCondition>({
  id: 'condition.it-entered-under-your-control',
  family: 'condition',
  leading: ['it'],
  cites: ['CR 110.2a (Permanents)', 'CR 603.7 (Handling Triggered Abilities)'],
  examples: ['it entered under your control'],
  rejects: [
    'it entered',
    'it entered under your control this turn',
    'it entered under its owner’s control',
    'it entered under an opponent’s control',
    'that creature entered under your control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/it entered under your control(?![\p{L}\p{N}])(?!\s+this turn)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'itEnteredUnderYourControl' },
        span: r.value.span,
        rule: 'condition.it-entered-under-your-control',
      },
      pos: r.pos,
    };
  },
});

export const ENTERED_UNDER_CONTROL_CONDITION_RULES = [CONDITION_IT_ENTERED_UNDER_YOUR_CONTROL];
