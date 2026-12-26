/**
 * `effect.harness`: the keyword action of the Infinity Stone cards. The lowering is in `lower/harness.ts`.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.harness';

/**
 * `effect.harness`: "Harness ~" (CR 701.64a: "If this permanent isn't harnessed, it becomes harnessed."). Only the permanent itself: the engine's `harness`. Not read: another permanent,
 * "it", a target.
 */
export const EFFECT_HARNESS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['harness'],
  cites: ['CR 701.64a (Harness)', 'CR 701.64b (Harness)'],
  examples: ['harness ~', 'Harness ~'],
  rejects: ['harness it', 'harness target artifact', 'harness', 'harness ~ and draw a card'],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`harness ~${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return { ok: true, value: [makeClause(ID, 'harness', {}, r.value.span)], pos: r.pos };
  },
});

export const HARNESS_EFFECT_RULES = [EFFECT_HARNESS];
