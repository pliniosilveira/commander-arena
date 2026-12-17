/**
 * Effect rule of Gorgon Recluse (deck support issue 203): a creature destroyed at end of combat.
 *
 * - `effect.destroy-at-end-of-combat`: "destroy that creature at end of combat" (CR 603.7, 603.7c, 701.8, 511.1): the instruction `effect.destroy` reads, made a delayed triggered ability of
 *   the controller about the object it names. The lowering of the sentences reads it where the engine can bind that object ("that creature" or "it" of a trigger that names one) and refuses
 *   it anywhere else.
 */
import { fail, pattern, sequence } from '../../combinators';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.destroy-at-end-of-combat';

/** `effect.destroy-at-end-of-combat`: "destroy that creature" and "at end of combat" (or "at the end of combat"), ending the sentence. */
export const EFFECT_DESTROY_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['destroy'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 701.8 (Destroy)',
    'CR 511.1 (End of Combat Step)',
  ],
  examples: [
    'destroy that creature at end of combat',
    'destroy it at end of combat',
    'destroy that creature at the end of combat',
  ],
  rejects: [
    'destroy that creature',
    'destroy that creature at the beginning of the next end step',
    'destroy that creature at end of turn',
    'destroy that creature at end of combat and draw a card',
    'destroy that creature at the end of combat on your turn',
    'destroy that creature at end of the combat',
    'at end of combat',
  ],
  parse: (ctx, pos) => {
    // Only a sentence that says "at end of combat" is read: reading the plain destroy instruction of any other "destroy ..." text here would
    // move the diagnostics' closest rule (the later plain `effect.destroy` read comes from the parser's cache and records nothing).
    if (!/^[^.]*? at (?:the )?end of combat(?![\p{L}\p{N}])/iu.test(ctx.text.slice(pos))) {
      return fail(ctx, pos);
    }
    const r = spanned(
      sequence(
        family<Clauses>('effect', { only: ['effect.destroy'] }),
        pattern(/ at (?:the )?end of combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [inner] = r.value.value[0];
    if (inner === undefined || r.value.value[0].length !== 1) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(ID, 'destroyAtEndOfCombat', inner.args, r.value.span)],
      pos: r.pos,
    };
  },
});

export const DESTROY_AT_END_OF_COMBAT_EFFECT_RULES = [EFFECT_DESTROY_AT_END_OF_COMBAT].map(quietly);
