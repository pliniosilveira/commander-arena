/**
 * Effect rule of the Blood Rites deck (Clavileño, First of the Blessed): "It gains \"When ~ dies, ...\"" with no duration, a triggered ability given to the object for the rest of the game.
 */
import { fail, literal, type Parser, sequence } from '../../combinators';
import type { IrNoun, IrQuotedAbility } from '../../ir/types';
import { defineRule, family } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, single } from './operands';

const ID = 'effect.gains-triggered-ability-permanently';

/** A quoted triggered ability: an activated or a mana ability given for good is not read. */
const TRIGGERED_QUOTE: Parser<IrQuotedAbility> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false });
  if (!read.ok) return read;
  return read.value.ability.kind === 'triggered' ? read : fail(ctx, pos);
};

/**
 * `effect.gains-triggered-ability-permanently`: "it gains \"When ~ dies, draw a card.\"" (CR 611.2a, 613.1f, 611.2c: an effect of a resolving ability with no duration lasts for the rest
 * of the game, and the permanent is the one named as the effect resolves; the abilities it has are read in layer 6). The subject is "it", the permanent an earlier sentence of the ability
 * named; the words in quotes are one triggered ability, read as an ability of the permanent that has it. The engine's `grantAbility` with the duration `permanent`. Not read: a duration, a
 * keyword with it, a target or a group as the subject, an activated or a mana ability, "has", two abilities.
 */
export const EFFECT_GAINS_TRIGGERED_ABILITY_PERMANENTLY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'it gains "When ~ dies, draw a card."',
    'it gains "When ~ dies, draw a card and create a tapped 4/3 white and black Vampire Demon creature token with flying."',
    'it gains "Whenever ~ attacks, you gain 1 life."',
  ],
  rejects: [
    'it gains "When ~ dies, draw a card." until end of turn',
    'it gains flying and "When ~ dies, draw a card."',
    'it gains "{T}: Add {G}."',
    'it gains "{T}: Draw a card."',
    'it has "When ~ dies, draw a card."',
    'it gains "When ~ dies, draw a card',
    'it gains flying',
    'they gain "When ~ dies, draw a card."',
    'target creature gains "When ~ dies, draw a card."',
  ],
  parse: single(
    ID,
    sequence(family<IrNoun>('noun', { only: ['noun.it'] }), literal(' gains '), TRIGGERED_QUOTE),
    ([objects, , ability]) => ({ verb: 'grantAbilityPermanently', args: { objects, ability } }),
  ),
});

export const GRANT_PERMANENTLY_EFFECT_RULES = [EFFECT_GAINS_TRIGGERED_ABILITY_PERMANENTLY];
