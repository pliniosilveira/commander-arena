/**
 * "Return another permanent you control that shares a permanent type with it to its owner's hand." (Cloudstone Curio; CR 110.4, 205.2a, 608.2c, 608.2d): the controller chooses, as the
 * ability resolves, a permanent they control other than the one that entered which has one of its permanent types. The engine's `moveToZone` of a `choose` selector whose filter has
 * `sharesPermanentTypeWith`. Not read: a target, another zone, "card types", a permanent that may be the one that entered.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.return-sharing-permanent-type';

export const EFFECT_RETURN_SHARING_PERMANENT_TYPE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 110.4 (Permanent Types)',
    'CR 205.2a (Card Types)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "return another permanent you control that shares a permanent type with it to its owner's hand",
  ],
  rejects: [
    "return another permanent you control that shares a card type with it to its owner's hand",
    "return a permanent you control that shares a permanent type with it to its owner's hand",
    "return another permanent that shares a permanent type with it to its owner's hand",
    'return another permanent you control that shares a permanent type with it to the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /return another permanent you control that shares a permanent type with it to its owner['’]s hand(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const it = makeNoun(ID, span, 'triggerSubject', { raw: 'it' });
    return {
      ok: true,
      value: [makeClause(ID, 'returnSharingPermanentType', { it }, span)],
      pos: r.pos,
    };
  },
});
