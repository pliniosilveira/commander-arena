/**
 * `effect.sacrifice`: "Sacrifice ~", "sacrifice another permanent", "sacrifice a creature" (CR
 * 701.21). You can only sacrifice permanents you control (CR 701.21a), so the object is "~" or a
 * noun the acting player picks (`noun.a-permanent`), never a target and never someone else's. "Sacrifice it"
 * (stage P23: "sacrifice it unless it escaped") is read too; the binding pass says what "it" is, and the
 * lowering sacrifices only the permanent the ability belongs to. Since stage P30 (D-135) "any number of other permanents" is read too
 * (CR 701.21a: the player chooses none, some or all), and since stage P41 (D-188) "one or more Treasures" (some or all, not none).
 */
import { literal, optional, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_SACRIFICE = defineRule<Clauses>({
  id: 'effect.sacrifice',
  family: 'effect',
  leading: ['sacrifice'],
  cites: [
    'CR 701.21 (Sacrifice)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'sacrifice another permanent',
    'sacrifice a creature',
    'sacrifice ~',
    'sacrifice two lands',
    'sacrifice X lands',
    'sacrifice X creatures',
    'sacrifice an artifact',
    'sacrifice a Dragon',
    'sacrifice it',
    'sacrifice that permanent',
    'sacrifice a token',
    'sacrifice two tokens',
    'sacrifice any number of other permanents',
    'sacrifice any number of creatures',
    'sacrifice any number of creatures each with base power or toughness 1 or less',
    'sacrifice one or more Treasures',
    'sacrifice one or more other creatures',
    'sacrifice up to three Zombies',
    'sacrifice up to two other creatures',
    'sacrifice a permanent of their choice that shares a card type with it',
    'sacrifice a permanent that shares a card type with the chosen card',
    // Rakdos, Patron of Chaos (issue 685): the player who sacrifices chooses anyway (CR 701.21a), so "of their choice" adds nothing.
    'sacrifice two nonland, nontoken permanents of their choice',
  ],
  rejects: [
    'sacrifice target creature',
    'sacrifice a creature an opponent controls',
    'sacrifice',
    'sacrifice X',
    'sacrifice X target creatures',
    'sacrifice X creatures an opponent controls',
    'sacrifice them',
    'sacrifice that card',
    'sacrifice all creatures',
    'sacrifice any number of creatures an opponent controls',
    'sacrifice any number of target creatures',
    'sacrifice one or more target creatures',
    'sacrifice one or more creatures an opponent controls',
    'sacrifice up to one creature',
    'sacrifice up to three Zombies you control',
    'sacrifice up to three target creatures',
    'sacrifice up to X creatures',
  ],
  parse: single(
    'effect.sacrifice',
    sequence(
      literal('sacrifice '),
      family<IrNoun>('noun', {
        only: [
          'noun.self',
          'noun.a-permanent-sharing-type',
          // Spirit-Sister's Call: "a permanent that shares a card type with the chosen card".
          'noun.a-permanent-sharing-type-with-chosen',
          'noun.a-permanent',
          // Shire Shirriff: "sacrifice a token", a token of any kind.
          'noun.a-token',
          // CR 107.3a, 701.21a (Nahiri's Lithoforming): "Sacrifice X lands", the X of the spell.
          'noun.x-permanents',
          'noun.any-number-permanents',
          'noun.one-or-more-permanents',
          // Ravenous Rotbelly (CR 701.21a): "you may sacrifice up to three Zombies".
          'noun.up-to-n-permanents',
          'noun.it',
          // Grafted Exoskeleton: "sacrifice that permanent", the permanent the trigger is about.
          'noun.that-object',
        ],
      }),
      optional(literal(' of their choice'), undefined),
    ),
    ([, objects]) => ({ verb: 'sacrifice', args: { objects } }),
  ),
});

/**
 * `effect.sacrifice-all-you-control`: "sacrifice all Dragons you control", "sacrifice all creatures you control" (Day of the Dragons; CR 701.21a, 608.2c): every permanent of the kind that
 * the controller of the effect controls is sacrificed at once, nobody choosing (the engine's `sacrifice` of an `each` selector). Only permanents "you control" are said: a sacrifice is made by
 * the permanent's controller (CR 701.21a), so another controller is another instruction (`effect.sacrifice` of "each player sacrifices all ... they control"). Not read: "all" with no controller,
 * an opponent's permanents, "other", "target", a trailing "of their choice".
 */
export const EFFECT_SACRIFICE_ALL_YOU_CONTROL = defineRule<Clauses>({
  id: 'effect.sacrifice-all-you-control',
  family: 'effect',
  leading: ['sacrifice'],
  cites: ['CR 701.21a (Sacrifice)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'sacrifice all Dragons you control',
    'sacrifice all creatures you control',
    'sacrifice all artifacts you control',
  ],
  rejects: [
    'sacrifice all creatures',
    'sacrifice all Dragons',
    'sacrifice all creatures an opponent controls',
    'sacrifice all other creatures you control',
    'sacrifice all creatures you control of their choice',
    'sacrifice all target creatures you control',
    'sacrifice a Dragon you control',
  ],
  parse: single(
    'effect.sacrifice-all-you-control',
    sequence(
      literal('sacrifice '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.all-permanents'] }),
        (n) => n.det === 'each' && !n.other && n.filter.controller === 'you',
      ),
    ),
    ([, objects]) => ({ verb: 'sacrifice', args: { objects } }),
  ),
});

export const SACRIFICE_RULES = [EFFECT_SACRIFICE, EFFECT_SACRIFICE_ALL_YOU_CONTROL];
