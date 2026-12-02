/**
 * Noun rules of the Fae Dominion deck (issue 138): "each creature with power greater than the number of cards in your hand" (Nightmare Unmaking, CR 208.1, 402.1, 608.2c).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { permanentPhrase } from './phrases';

const ID = 'noun.each-with-power-versus-hand-size';

/**
 * `noun.each-with-power-versus-hand-size`: "each creature with power greater than the number of cards in your hand" (CR 208.1, 402.1, 608.2c): every creature whose power, as the effect
 * resolves, is more (or less) than the number of cards in the hand of the controller of the effect. The engine's `powerComparedToHandSize`, read where an effect's `each` selector is
 * read. Not read: "all", "other", a number written in the phrase, "or equal to", another player's hand, "the number of cards in a hand", a controller said in the phrase, a plural.
 */
export const NOUN_EACH_WITH_POWER_VERSUS_HAND_SIZE = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 208.1 (Power/Toughness)',
    'CR 402.1 (Hand)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each creature with power greater than the number of cards in your hand',
    'each creature with power less than the number of cards in your hand',
  ],
  rejects: [
    'all creatures with power greater than the number of cards in your hand',
    'each creature with power greater than or equal to the number of cards in your hand',
    'each creature with power greater than 3',
    "each creature with power greater than the number of cards in an opponent's hand",
    'each creature with power greater than the number of cards in their hand',
    'each creature with power greater than the number of cards in your graveyard',
    'each creatures with power greater than the number of cards in your hand',
    'each other creature with power greater than the number of cards in your hand',
    'each creature you control with power greater than the number of cards in your hand',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each '),
      permanentPhrase(false),
      pattern(
        / with power (greater|less) than the number of cards in your hand(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter, comparison] = r.value;
    // A phrase that already says who controls the creatures is not this one.
    if (filter.controller !== undefined) return fail(ctx, pos);
    const than = comparison[1]?.toLowerCase() === 'less' ? 'less' : 'greater';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, powerComparedToHandSize: than, raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const FAE_DOMINION_NOUN_RULES = [NOUN_EACH_WITH_POWER_VERSUS_HAND_SIZE];
