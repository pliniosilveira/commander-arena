/**
 * Effect rule of Harold and Bob, First Numens (Mutant Menace deck): a card that returns to the battlefield as an Aura with an enchant ability of its own and one quoted static ability.
 */
import { fail, literal, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrQuotedAbility } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

/** A static ability in quotes (the period of the sentence is inside the quotes). */
const QUOTED_STATIC: Parser<IrQuotedAbility> = satisfy(
  (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false, statics: true }),
  (quoted) => quoted.ability.kind === 'static',
);

const ID = 'effect.return-it-as-aura';

/**
 * `effect.return-it-as-aura`: "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color.'\"
 * ~ loses all other abilities" (Harold and Bob, First Numens; CR 303.4f, 303.4g, 613.1d, 613.1f, 205.1a): the card enters as an Aura enchantment that enchants what the enchant ability
 * says, with that ability and the one static ability in quotes, and no other. Two sentences that `splitSentences` keeps together. The engine's `moveToZone` of the card the creature
 * became (`triggerCard`) with `asAura`. Not read: another type, "it's an Aura" with no "enchantment", an enchant ability that is not a permanent phrase, more than one quoted ability, a quoted
 * ability that is not static, a different loss of abilities ("loses all abilities"), the first sentence alone.
 */
export const EFFECT_RETURN_IT_AS_AURA = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 303.4f (Enchantments)',
    'CR 303.4g (Enchantments)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 205.1a (Card Types)',
  ],
  examples: [
    "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color. You get two rad counters.'\" ~ loses all other abilities",
    'return it to the battlefield. It’s an Aura enchantment with enchant Forest you control and "Enchanted Forest has \'{T}: Add {G}.\'" ~ loses all other abilities',
  ],
  rejects: [
    "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\"",
    "return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\" ~ loses all abilities",
    "return it to the battlefield. It's an Aura with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\" ~ loses all other abilities",
    "return it to the battlefield. It's an enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\" ~ loses all other abilities",
    "return it to the battlefield. It's an Aura enchantment with enchant Forest you control. ~ loses all other abilities",
    'return it to the battlefield. It\'s an Aura enchantment with enchant Forest you control and "Whenever ~ attacks, draw a card." ~ loses all other abilities',
    "return it to the battlefield tapped. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\" ~ loses all other abilities",
    "return that card to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add {G}.'\" ~ loses all other abilities",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/return it to the battlefield\. It['’]s an Aura enchantment with enchant /iu),
      family<IrNoun>('noun', {
        only: ['noun.bare-permanent', 'noun.bare-land-type-you-control'],
      }),
      literal(' and '),
      QUOTED_STATIC,
      pattern(/ ~ loses all other abilities(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [, enchant, , quoted] = r.value;
    return {
      ok: true,
      value: [makeClause(ID, 'returnAsAura', { enchant, quoted }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

/** Before `effect.return`, whose phrase ("return it to the battlefield ...") is a prefix of this one. */
export const RETURN_AS_AURA_EARLY_EFFECT_RULES = [EFFECT_RETURN_IT_AS_AURA].map(quietly);
