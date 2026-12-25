/**
 * Effect of the ability that casts a card face down with the mana spent on its {X}: `effect.cast-face-down-masked`.
 */
import { pattern, sequence } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const TEXT =
  "you may choose a creature card in your hand whose mana cost could be paid by some amount of, or all of, the mana you spent on {X}. If you do, you may cast that card face down as a 2/2 creature spell without paying its mana cost. If the creature that spell becomes as it resolves has not been turned face up and would assign or deal damage, be dealt damage, or become tapped, instead it's turned face up and assigns or deals damage, is dealt damage, or becomes tapped";

/**
 * `effect.cast-face-down-masked`: Illusionary Mask's ability, all three sentences (CR 608.2g, 708.4, 614.1), which `splitSentences` keeps together. The engine's `castFree`
 * of a creature card of the hand with `masked`. Read only in full and only in this wording.
 */
export const EFFECT_CAST_FACE_DOWN_MASKED = defineRule<Clauses>({
  id: 'effect.cast-face-down-masked',
  family: 'effect',
  leading: ['you', 'choose'],
  cites: [
    'CR 608.2g (Casting as part of resolution)',
    'CR 708.4 (Face-Down Spells and Permanents)',
  ],
  examples: [TEXT],
  rejects: [
    'you may choose a creature card in your hand',
    TEXT.slice(0, TEXT.indexOf('. If the creature')),
  ],
  parse: single(
    'effect.cast-face-down-masked',
    sequence(
      pattern(
        /(?:you may )?choose a creature card in your hand whose mana cost could be paid by some amount of, or all of, the mana you spent on \{X\}\. if you do, you may cast that card face down as a 2\/2 creature spell without paying its mana cost\. if the creature that spell becomes as it resolves has not been turned face up and would assign or deal damage, be dealt damage, or become tapped, instead it['’]s turned face up and assigns or deals damage, is dealt damage, or becomes tapped(?![\p{L}\p{N}])/iu,
      ),
    ),
    () => ({ verb: 'castFaceDownMasked', args: {} }),
  ),
});

export const CAST_MASKED_EFFECT_RULES = [EFFECT_CAST_FACE_DOWN_MASKED].map(quietly);
