/**
 * Effect rule of Garruk Relentless (issue 143): "That creature deals damage equal to its power to him." (CR 120.3, 120.3c Damage, 608.2b; rules text unchecked): the creature the sentence
 * before it named deals the damage back to the permanent with the ability, which a card named after a person calls "him" or "her". The engine's `dealDamage` with `from` the target
 * and `to` the permanent itself; damage to a planeswalker removes that many loyalty counters.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, single } from './operands';

const ID = 'effect.damage-back-to-self';

/**
 * `effect.damage-back-to-self`: "that creature deals damage equal to its power to him", "that creature deals 2 damage to her". Only "him", "her" and "~" are the card itself here: "it" would be
 * the creature. Not read: another recipient, "that player", no amount, a second instruction in the same sentence.
 */
export const EFFECT_DAMAGE_BACK_TO_SELF = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: ['CR 120.3 (Damage)', 'CR 608.2b (Resolving Spells and Abilities)'],
  examples: [
    'that creature deals damage equal to its power to him',
    'that creature deals damage equal to its power to her',
    'that creature deals 2 damage to him',
    'that permanent deals damage equal to its toughness to him',
    // Vein Drinker (CR 120.3): a permanent named by its own name.
    'that creature deals damage equal to its power to ~',
  ],
  rejects: [
    'that creature deals damage equal to its power to it',
    'that creature deals damage equal to its power to them',
    'that creature deals damage equal to its power to himself',
    'that creature deals damage equal to its power to you',
    'that creature deals damage to him',
    'that creature deals damage equal to its power',
    'that creature deals damage equal to its power to him and draw a card',
    'that creature deals damage equal to its power to ~ and you',
    'that creatures deals damage equal to its power to him',
    'target creature deals damage equal to its power to him',
  ],
  parse: single(
    ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      literal(' deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      spanned(pattern(/(?:him|her|~)(?![\p{L}\p{N}])(?! and\b)/iu)),
    ),
    ([source, , amount, , who]) => ({
      verb: 'dealDamage',
      args: {
        source,
        amount,
        to: {
          kind: 'noun',
          det: 'self',
          filter: { raw: who.value[0] },
          upTo: false,
          plural: false,
          other: false,
          span: who.span,
          rule: ID,
        } satisfies IrNoun,
      },
    }),
  ),
});

export const DAMAGE_BACK_TO_SELF_EFFECT_RULES = [quietly(EFFECT_DAMAGE_BACK_TO_SELF)];
