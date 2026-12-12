/**
 * Effect rule of the Science! (Fallout) deck, Bottle-Cap Blast: "If excess damage was dealt to a permanent this way, create that many tapped Treasure tokens."
 */
import { fail, literal, sequence } from '../../combinators';
import { defineRule, family, quietly } from '../registry';
import type { Clauses } from './operands';

/**
 * `effect.if-excess-damage-create-that-many`: "If excess damage was dealt to a permanent this way, create that many tapped Treasure tokens." (CR 120.10 (excess damage), 608.2c (this way),
 * 111.10a (Treasure)): the tokens are as many as the excess damage the `dealDamage` instruction before it dealt to permanents; no excess is no tokens, which is the same as the "if". The
 * count replaces "that many" with the engine's `thisWay` of `excessDamageDealt`, which the lowering reads only after a `dealDamage`. Not read: "to a creature", another noun after "that many",
 * a count other than "that many", other words after the tokens.
 */
export const EFFECT_IF_EXCESS_DAMAGE_CREATE_THAT_MANY = defineRule<Clauses>({
  id: 'effect.if-excess-damage-create-that-many',
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 120.10 (Damage)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 111.10a (Tokens)',
  ],
  examples: [
    'if excess damage was dealt to a permanent this way, create that many tapped Treasure tokens',
    'if excess damage was dealt to a permanent this way, create that many Treasure tokens',
  ],
  rejects: [
    'if excess damage was dealt to a creature this way, create that many tapped Treasure tokens',
    'if excess damage was dealt to a permanent this way, create two tapped Treasure tokens',
    'if excess damage was dealt to a permanent this way, create that many tapped Treasure tokens for each land you control',
    'if damage was dealt to a permanent this way, create that many tapped Treasure tokens',
    'if excess damage was dealt to a permanent this way, draw that many cards',
  ],
  parse: (ctx, pos) => {
    const lead = sequence(literal('if excess damage was dealt to a permanent this way, '))(
      ctx,
      pos,
    );
    if (!lead.ok) return lead;
    const inner = family<Clauses>('effect', { only: ['effect.create-token'] })(ctx, lead.pos);
    if (!inner.ok) return fail(ctx, pos);
    const [only, ...more] = inner.value;
    const token = only?.args.token;
    if (only === undefined || more.length > 0 || token?.kind !== 'token') return fail(ctx, pos);
    if (token.count.kind !== 'triggerDamage' || token.count.thatMany !== true)
      return fail(ctx, pos);
    const span = { start: pos, end: inner.pos };
    return {
      ok: true,
      value: [
        {
          ...only,
          span,
          rule: 'effect.if-excess-damage-create-that-many',
          args: {
            ...only.args,
            token: {
              ...token,
              count: { kind: 'thisWay', what: 'excessDamageDealt', words: [], span },
            },
          },
        },
      ],
      pos: inner.pos,
    };
  },
});

export const EXCESS_TREASURE_EFFECT_RULES = [EFFECT_IF_EXCESS_DAMAGE_CREATE_THAT_MANY].map(quietly);
