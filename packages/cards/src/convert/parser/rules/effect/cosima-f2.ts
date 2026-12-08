/**
 * Effect rule of the From Cute to Brute deck, group F2 (Cosima, God of the Voyage): "return ~ to the battlefield with X +1/+1 counters on it" (CR 122.6, 614.1c, 400.7), the card of an
 * ability that works from exile coming back with as many counters as an amount the sentence defines ("..., where X is the number of voyage counters on it").
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.return-self-with-x-counters';

/**
 * `effect.return-self-with-x-counters`: "return ~ to the battlefield with X +1/+1 counters on it" (CR 122.6, 614.1c, 400.7): the card the ability belongs to enters the battlefield with X counters
 * of the kind, put on as it enters (a replacement effect), X being what the "where X is ..." of the sentence says, read before the card moves (the card that comes back is a new object, CR 400.7).
 * The control is the one the text says, if any: none means the owner's, as the card is the owner's (CR 110.2a, 108.4). The lowering of a clause with the amount is the engine's `moveToZone` of
 * the card with `withCountersAmount`, and only where the ability works from exile. Not read: another noun ("it", "target creature card"), another amount than X, a plural counter word after
 * "one", no counter, a zone said before ("from exile", `effect.return` reads the other places), "tapped" or other words between.
 */
export const EFFECT_RETURN_SELF_WITH_X_COUNTERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 122.6 (Counters)',
    'CR 614.1c (Replacement Effects)',
    'CR 400.7 (General)',
    'CR 107.3m (Numbers and Symbols)',
  ],
  examples: [
    'return ~ to the battlefield with X +1/+1 counters on it',
    'return ~ to the battlefield with X finality counters on it',
  ],
  rejects: [
    'return ~ to the battlefield',
    'return ~ to the battlefield with a +1/+1 counter on it',
    'return ~ to the battlefield with two +1/+1 counters on it',
    'return ~ to the battlefield with X +1/+1 counters',
    'return ~ to the battlefield with X +1/+1 counter on it',
    'return ~ to the battlefield tapped with X +1/+1 counters on it',
    'return it to the battlefield with X +1/+1 counters on it',
    'return target creature card to the battlefield with X +1/+1 counters on it',
    'return ~ to its owner’s hand with X +1/+1 counters on it',
    'return ~ to the battlefield with Y +1/+1 counters on it',
    'return ~ to the battlefield with X +1/+1 counters on it and tapped',
  ],
  parse: single(
    ID,
    sequence(
      literal('return '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      spanned(
        sequence(
          literal(' to the battlefield with '),
          pattern(/X (?=[+-]\d+\/[+-]\d+|[a-z])/u),
          pattern(/[+-]\d+\/[+-]\d+|[a-z]+/iu),
          pattern(/ counters on it(?![\p{L}\p{N}])/iu),
        ),
      ),
    ),
    ([, objects, placed]) => {
      const span = placed.span;
      const [, x, counter] = placed.value;
      const amount: IrAmount = {
        kind: 'x',
        span: { start: span.start, end: span.start + x.length },
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        countersAmount: { counter: counter[0].toLowerCase(), amount },
        span,
        rule: ID,
      };
      return { verb: 'return', args: { objects, to } };
    },
  ),
});

export const COSIMA_F2_EFFECT_RULES = [EFFECT_RETURN_SELF_WITH_X_COUNTERS];
