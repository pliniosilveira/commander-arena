/**
 * Effect rules of the Heads I Win deck (Planar Chaos, Krark, the Thumbless): what happens to the spell a cast trigger is about, "that spell".
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.counter-that-spell`: "counter that spell" (CR 701.6; Planar Chaos): the spell the trigger is about (`triggerSubject`), countered. The validation refuses it where the trigger is not
 * about a spell. Not read: "counter that spell unless its controller pays", "counter target spell", "counter it", a second instruction, "that spells".
 */
export const EFFECT_COUNTER_THAT_SPELL = defineRule<Clauses>({
  id: 'effect.counter-that-spell',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6 (Counter)'],
  examples: ['counter that spell'],
  rejects: [
    'counter that spell unless its controller pays {1}',
    'counter target spell',
    'counter it',
    'counter that spells',
    'counter that spell and draw a card',
    'counter that spell, then draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`counter that spell${BOUNDARY}(?!,| and\\b| then\\b| unless\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.counter-that-spell', 'counterThatSpell', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-that-spell`: "return that spell to its owner's hand" (CR 400.3, 608.2c; Krark, the Thumbless): the spell the trigger is about leaves the stack for its owner's hand. The
 * engine's `moveToZone` of the triggering spell. Not read: "return it", "return target spell", another zone, a second instruction.
 */
export const EFFECT_RETURN_THAT_SPELL = defineRule<Clauses>({
  id: 'effect.return-that-spell',
  family: 'effect',
  leading: ['return'],
  cites: ['CR 400.3 (General)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ["return that spell to its owner's hand", 'return that spell to its owner’s hand'],
  rejects: [
    'return it to its owner’s hand',
    "return target spell to its owner's hand",
    "return that spell to its owner's graveyard",
    'return that spell to your hand',
    "return that spell to its owner's hand and draw a card",
    "return that spells to its owner's hand",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `return that spell to its owner['’]s hand${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.return-that-spell', 'returnThatSpell', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const THAT_SPELL_EFFECT_RULES = [EFFECT_COUNTER_THAT_SPELL, EFFECT_RETURN_THAT_SPELL].map(
  quietly,
);
