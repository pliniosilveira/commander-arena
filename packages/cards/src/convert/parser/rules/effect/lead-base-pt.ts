/**
 * Effect rule of the Turtle Power deck (Double Jump): "Until end of turn, it has base power and toughness 5/5." The engine's `setPt` (layer 7b) over the one permanent the text named
 * before, until end of turn: the words of `effect.base-pt` with the duration first, as `effect.lead-base-pt-gains` reads them with keywords after.
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { BASE_PT } from './becomes';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-base-pt';

/**
 * `effect.lead-base-pt`: "Until end of turn, it has base power and toughness 5/5." (CR 611.2a, 613.4b: one object, the one the text named before, gets base power and toughness until end of
 * turn, in layer 7b, so counters and "+N/+N" effects still apply, CR 613.4c). Not read: another duration, a target or a pronoun in the plural, "+N/+N", X, or more words after the numbers
 * (`effect.lead-base-pt-gains` reads " and gains [keywords]").
 */
export const EFFECT_LEAD_BASE_PT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, it has base power and toughness 5/5',
    'Until end of turn, that creature has base power and toughness 4/4',
  ],
  rejects: [
    'Until your next turn, it has base power and toughness 5/5',
    'Until end of turn, it has base power and toughness +1/+1',
    'Until end of turn, it has base power and toughness X/X',
    'Until end of turn, they have base power and toughness 5/5',
    'Until end of turn, target creature has base power and toughness 5/5',
    'Until end of turn, it has base power 5',
    'Until end of turn, it has base power and toughness 5/5 and draws a card',
    'Until end of turn it has base power and toughness 5/5',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.it', 'noun.that-object'] }),
      literal(' has '),
      BASE_PT(ID),
    )(ctx, pos);
    if (!head.ok) return head;
    const [duration, , subject, , basePt] = head.value;
    if (duration.scope !== 'untilEndOfTurn' || subject.plural || basePt.x === true) {
      return fail(ctx, pos);
    }
    // Only the whole sentence: more words after the numbers are another rule's (" and gains trample").
    const rest = ctx.text.slice(head.pos);
    if (rest.trim() !== '' && !rest.startsWith('.')) return fail(ctx, head.pos);
    const clause = makeClause(ID, 'setPt', { objects: subject, basePt }, basePt.span);
    return { ok: true, value: [{ ...clause, duration }], pos: head.pos };
  },
});

export const LEAD_BASE_PT_EFFECT_RULES = [EFFECT_LEAD_BASE_PT].map(quietly);
