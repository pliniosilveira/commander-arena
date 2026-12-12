/**
 * Effect rule of the Buckle Up deck (issue 176): `effect.return-as-creatures-if-x`: "Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less
 * from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types." (Dance of the Manse; CR 107.3a, 205.1b, 613.4b, 400.7).
 * The two sentences are one instruction (`segment.ts` keeps them together): the first is any return to the battlefield that `effect.return` reads, the second makes the permanents it
 * returns creatures of a stated power and toughness when the X announced for the spell is high enough. The engine's `moveToZone` with `asCreature`, chosen by a `conditional` on `xAtLeast`.
 * Not read: another zone, a power and toughness that is not two numbers, "or more" left out, "those cards", losing the other types ("instead of"), another keyword in the sentence, a
 * first sentence that is not a return to the battlefield.
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount, IrClause } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import type { Clauses } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

const SECOND_SENTENCE = new RegExp(
  `\\. if x is (\\d+) or more, those permanents are (\\d+)/(\\d+) creatures in addition to their other types${BOUNDARY}`,
  'iu',
);

export const EFFECT_RETURN_AS_CREATURES_IF_X = defineRule<Clauses>({
  id: 'effect.return-as-creatures-if-x',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 107.3a (Numbers and Symbols)',
    'CR 205.1b (Card Types)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 400.7 (General)',
  ],
  examples: [
    'return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types',
    'return X target artifact cards from your graveyard to the battlefield. If X is 3 or more, those permanents are 2/2 creatures in addition to their other types',
  ],
  rejects: [
    'return up to X target artifact cards from your graveyard to the battlefield',
    'return up to X target artifact cards from your graveyard to your hand. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types',
    'return up to X target artifact cards from your graveyard to the battlefield. If X is 6 or more, those cards are 4/4 creatures in addition to their other types',
    'return up to X target artifact cards from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures',
    'return up to X target artifact cards from your graveyard to the battlefield. If X is 6, those permanents are 4/4 creatures in addition to their other types',
    'return up to X target artifact cards from your graveyard to the battlefield. If X is 6 or more, those permanents are X/X creatures in addition to their other types',
    'return up to X target artifact cards from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types and gain flying',
  ],
  parse: (ctx, pos) => {
    // Only a text that carries the second sentence is this rule's: any other return is left to `effect.return`, so its diagnostics stay as they were.
    if (!SECOND_SENTENCE.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const returned = family<Clauses>('effect', { only: ['effect.return'] })(ctx, pos);
    if (!returned.ok) return returned;
    const [only, ...more] = returned.value;
    if (only === undefined || more.length > 0) return fail(ctx, pos);
    // Only a return onto the battlefield: the permanents are creatures as they enter.
    const to = only.args.to;
    if (to?.kind !== 'zoneSpec' || to.zone !== 'battlefield') return fail(ctx, pos);
    const tail = spanned(pattern(SECOND_SENTENCE))(ctx, returned.pos);
    if (!tail.ok) return fail(ctx, pos);
    const { span } = tail.value;
    const [, atLeast, power, toughness] = tail.value.value;
    const amount = (value: string | undefined): IrAmount => ({
      kind: 'number',
      value: Number(value),
      span,
    });
    const clause: IrClause = {
      ...only,
      span: { start: pos, end: tail.pos },
      rule: 'effect.return-as-creatures-if-x',
      args: {
        ...only.args,
        asCreatureIfXAtLeast: amount(atLeast),
        asCreaturePower: amount(power),
        asCreatureToughness: amount(toughness),
      },
    };
    return { ok: true, value: [clause], pos: tail.pos };
  },
});

export const RETURN_AS_CREATURES_EFFECT_RULES = [EFFECT_RETURN_AS_CREATURES_IF_X];
