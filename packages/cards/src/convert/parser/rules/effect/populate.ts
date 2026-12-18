/**
 * Effect rule of issue 160 (D-627): "Populate." (CR 701.36), the keyword action of Rootborn Defenses: choose a creature token you control and create a token that is a copy
 * of it. The engine runs `populate` (`rules/populate.ts`).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const ID = 'effect.populate';

/**
 * `effect.populate`: "populate" (CR 701.36a: choose a creature token you control and create a token that's a copy of that creature token; CR 701.36b: with none, no token).
 * The word alone: there is no number or object after it. Not read: "populate 2", "populating", "populate it", "populate target creature token".
 */
export const EFFECT_POPULATE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['populate'],
  cites: ['CR 701.36a (Populate)', 'CR 701.36b (Populate)'],
  examples: ['populate', 'Populate'],
  rejects: [
    'populate 2',
    'populating',
    'populate it',
    'populate target creature token',
    'populates',
    'populate twice',
    'populate X times',
  ],
  parse: single(ID, pattern(/populate(?![\p{L}\p{N}])/iu), () => ({ verb: 'populate', args: {} })),
});

/**
 * `effect.populate-times`: "Populate X times." (Full Flowering), "Populate twice.", "Populate three times." (CR 701.36a: populating is choosing a creature token and creating a copy of
 * it, so doing it N times in a row makes N copies, each of a creature token the controller chooses then, CR 608.2c; with X, the X of the spell, CR 107.3).
 * Not read: the bare word (the rule above), "once", a count that is not a number or X, "times" alone, and any words after the count.
 */
export const EFFECT_POPULATE_TIMES = defineRule<Clauses>({
  id: 'effect.populate-times',
  family: 'effect',
  leading: ['populate'],
  cites: [
    'CR 701.36a (Populate)',
    'CR 701.36b (Populate)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 107.3 (Variables)',
  ],
  examples: ['populate twice', 'populate three times', 'populate X times'],
  rejects: [
    'populate',
    'populate once',
    'populate times',
    'populate X',
    'populate a creature token',
  ],
  parse: (ctx, pos) => {
    const word = pattern(/populate(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!word.ok) return word;
    const twice = pattern(/ twice(?![\p{L}\p{N}])/iu)(ctx, word.pos);
    let count: IrAmount;
    let end: number;
    if (twice.ok) {
      end = twice.pos;
      count = { kind: 'number', value: 2, span: { start: word.pos, end } };
    } else {
      const times = sequence(
        literal(' '),
        family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
        literal(' times'),
      )(ctx, word.pos);
      if (!times.ok) return times;
      count = times.value[1];
      end = times.pos;
    }
    // "times" is the end of the word: "timeshare" is no count.
    if (/^[\p{L}\p{N}]/u.test(ctx.text.slice(end)))
      return { ok: false, at: end, expected: ['end'] };
    const span = { start: pos, end };
    return {
      ok: true,
      value: [makeClause('effect.populate-times', 'populateTimes', { count }, span)] as Clauses,
      pos: end,
    };
  },
});

/**
 * `effect.populate-tapped-attacking`: "Populate. The token enters tapped and attacking." (Ghired, Conclave Exile; CR 701.36a, 110.5b, 508.4): the second sentence says how the token
 * the populate just made enters, so it is one clause across the period, as "create a token that's a copy of that creature. The token enters tapped and attacking that player" is
 * (Echoing Assault). The controller chooses whom the token attacks (CR 508.4).
 * Not read: "attacking that player" (the engine asks the controller; that wording names a player), "enters tapped", "enters attacking", "the creature", and words after "attacking".
 */
export const EFFECT_POPULATE_TAPPED_ATTACKING = defineRule<Clauses>({
  id: 'effect.populate-tapped-attacking',
  family: 'effect',
  leading: ['populate'],
  cites: ['CR 701.36a (Populate)', 'CR 110.5b (Tokens)', 'CR 508.4 (Declare Attackers Step)'],
  examples: ['populate. The token enters tapped and attacking'],
  rejects: [
    'populate',
    'populate. The token enters tapped',
    'populate. The token enters attacking',
    'populate. The token enters tapped and attacking that player',
    'populate. The token enters tapped and attacking and gains haste',
    'populate. The creature enters tapped and attacking',
  ],
  parse: single(
    'effect.populate-tapped-attacking',
    pattern(/populate\. the token enters tapped and attacking(?![\p{L}\p{N}'’])(?=\.|$)/iu),
    () => ({ verb: 'populateTappedAttacking', args: {} }),
  ),
});

export const POPULATE_EFFECT_RULES = [
  EFFECT_POPULATE_TIMES,
  EFFECT_POPULATE_TAPPED_ATTACKING,
  EFFECT_POPULATE,
].map(quietly);
