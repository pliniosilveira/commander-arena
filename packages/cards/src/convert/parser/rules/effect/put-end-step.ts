/**
 * `effect.controller-sacrifices-put-at-end-step`: "Its controller sacrifices it at the beginning of the next end step." (CR 603.7, 603.7c, 701.21a, 109.4): the permanent an
 * instruction before it put onto the battlefield, sacrificed at the next end step by whoever controls it then. The engine's `delayedTrigger` of a `sacrifice` of `moved` with
 * `byController`; the lowering refuses it after anything else. Not read: "that creature's controller", "you sacrifice it", another step or object.
 */
import { fail, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.controller-sacrifices-put-at-end-step';

export const EFFECT_CONTROLLER_SACRIFICES_PUT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['its'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 701.21a (Sacrifice)',
  ],
  examples: [
    'its controller sacrifices it at the beginning of the next end step',
    'Its controller sacrifices it at the beginning of the next end step',
  ],
  rejects: [
    'its controller sacrifices it',
    'its controller sacrifices it at the beginning of your next end step',
    'its controller sacrifices them at the beginning of the next end step',
    'its owner sacrifices it at the beginning of the next end step',
    'its controller exiles it at the beginning of the next end step',
    'its controller sacrifices it at the beginning of the next end step and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /its controller sacrifices it at the beginning of the next end step(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(ID, 'controllerSacrificesPutAtEndStep', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const PUT_END_STEP_EFFECT_RULES = [EFFECT_CONTROLLER_SACRIFICES_PUT];
