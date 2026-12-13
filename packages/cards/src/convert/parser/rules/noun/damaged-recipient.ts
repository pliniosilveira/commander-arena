/**
 * `noun.that-permanent-or-player` (Ghyrson Starn, Kelermorph): the permanent or player the damage that caused a trigger was dealt to.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `noun.that-permanent-or-player`: "that permanent or player" (CR 120.2, 603.2: the recipient of the damage event of a `sourceDealsDamage` trigger). Not read: "that permanent" or "that
 * player" alone (other rules), "that creature or player", "target permanent or player".
 */
export const NOUN_THAT_PERMANENT_OR_PLAYER = defineRule<IrNoun>({
  id: 'noun.that-permanent-or-player',
  family: 'noun',
  leading: ['that'],
  cites: ['CR 120.2 (Damage)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['that permanent or player'],
  rejects: [
    'that permanent or',
    'that creature or player',
    'target permanent or player',
    'that permanent or players',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/that permanent or player(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'triggerDamagedRecipient',
      filter: { raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.that-permanent-or-player',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});
