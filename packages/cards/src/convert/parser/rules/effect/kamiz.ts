/**
 * Effect rule of Kamiz, Obscura Oculus: "Then choose another attacking creature with lesser power." (CR 608.2d, 208.1). The sentence after it ("That creature gains double
 * strike until end of turn.") names the creature chosen, which the binding pass reads as the mention this rule makes.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from '../trigger/subjects';
import { type Clauses, single } from './operands';

/**
 * `effect.choose-attacker-lesser-power`: "choose another attacking creature with lesser power" (CR 608.2d: the controller of the ability chooses as it resolves; CR 208.1: "lesser
 * power" is less than the power of the creature the sentences before spoke of, read after them, so a counter they put on it counts). The engine's `chooseObjects` of the attackers
 * whose power is under the power of that creature, which "that creature" of the next sentence names. Not read: a target (it is not targeted), a number of creatures, "you control",
 * "greater power", "equal power", another quality than power.
 */
export const EFFECT_CHOOSE_ATTACKER_LESSER_POWER = defineRule<Clauses>({
  id: 'effect.choose-attacker-lesser-power',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 208.1 (Power and Toughness)',
    'CR 508.1k (Declare Attackers Step)',
  ],
  examples: ['choose another attacking creature with lesser power'],
  rejects: [
    'choose another attacking creature',
    'choose another attacking creature with greater power',
    'choose target attacking creature with lesser power',
    'choose another attacking creature you control with lesser power',
    'choose two attacking creatures with lesser power',
    'choose an attacking creature with lesser power',
    'choose another creature with lesser power',
    'choose another attacking creature with lesser power and draw a card',
  ],
  parse: single(
    'effect.choose-attacker-lesser-power',
    sequence(
      literal('choose '),
      map(
        spanned(pattern(/another attacking creature with lesser power(?![\p{L}\p{N}])/iu)),
        ({ span }) =>
          makeNoun(
            'effect.choose-attacker-lesser-power',
            span,
            'a',
            { types: ['creature'], attacking: true, raw: 'another attacking creature' },
            true,
          ),
      ),
    ),
    ([, what]) => ({ verb: 'chooseLesserPower', args: { objects: what } }),
  ),
});

export const KAMIZ_EFFECT_RULES = [EFFECT_CHOOSE_ATTACKER_LESSER_POWER].map(quietly);
