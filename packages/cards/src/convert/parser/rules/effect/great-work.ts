/**
 * `effect.exile-self-then-return`: "exile ~, then return it to the battlefield" (The Great Work, the back of Urabrask, whose reminder says "front face up"; CR 400.7, 110.2a, 712.8a):
 * the permanent is exiled and the card it became returns as a new object, a double-faced card front face up, under the control of the controller of the ability, as no controller is said.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-self-then-return';

export const EFFECT_EXILE_SELF_THEN_RETURN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 400.7 (General)', 'CR 110.2a (Permanents)', 'CR 712.8a (Double-Faced Cards)'],
  examples: ['Exile ~, then return it to the battlefield'],
  rejects: [
    'Exile ~, then return it to the battlefield tapped',
    'Exile ~, then return it to the battlefield transformed',
    "Exile ~, then return it to the battlefield under its owner's control",
    'Exile ~, then return it to your hand',
    'Exile it, then return it to the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/exile ~, then return it to the battlefield(?=\.?$)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'exileSelfThenReturn', {}, r.value.span)],
      pos: r.pos,
    };
  },
});
