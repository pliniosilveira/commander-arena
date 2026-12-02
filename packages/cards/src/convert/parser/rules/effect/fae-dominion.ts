/**
 * Effect rules of the Fae Dominion deck (issue 138): "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (Spell Stutter). The
 * engine runs `counterUnlessPays` with a fixed generic cost and a counted generic amount, paid as one sum; the lowering is in `lower/fae-dominion.ts`.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrColorSpec, IrCost, IrDuration, IrNoun, IrTypeList } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { BASE_PT, COLOR, CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, single } from './operands';

/**
 * `effect.counter-unless-pays-plus`: "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (CR 701.6 counter; CR 118.12a: the
 * controller of the spell may pay the whole cost as the effect resolves; CR 608.2c: the count is read as it resolves; CR 107.3 mana symbols). A fixed generic cost, then exactly
 * "{1}" for each object a count names. Not read: other symbols, a number other than {1} for the count, "up to one" spells, a spell or ability, "that player" or "you" paying.
 */
export const EFFECT_COUNTER_UNLESS_PAYS_PLUS = defineRule<Clauses>({
  id: 'effect.counter-unless-pays-plus',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6 (Counter)',
    'CR 118.12a (Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 107.3 (Mana and Mana Symbols)',
  ],
  examples: [
    'counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target spell unless its controller pays {1} plus an additional {1} for each creature you control',
    'counter target noncreature spell unless its controller pays {3} plus an additional {1} for each land you control',
  ],
  rejects: [
    'counter target spell unless its controller pays {2}',
    'counter target spell unless its controller pays {2} plus an additional {2} for each Faerie you control',
    'counter target spell unless its controller pays {2} plus an additional {1}',
    'counter target spell unless its controller pays {U} plus an additional {1} for each Faerie you control',
    'counter target spell unless that player pays {2} plus an additional {1} for each Faerie you control',
    'counter up to one target spell unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target creature unless its controller pays {2} plus an additional {1} for each Faerie you control',
    'counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control and draw a card',
  ],
  parse: single(
    'effect.counter-unless-pays-plus',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', { only: ['noun.target-spell'] }),
      literal(' unless its controller pays '),
      // Generic mana only: the engine adds the counted amount to a generic number (CR 118.12a).
      satisfy(
        family<IrCost>('cost', { only: ['cost.mana'] }),
        (cost) => cost.kind === 'mana' && cost.symbols.every((symbol) => /^\d+$/.test(symbol)),
      ),
      literal(' plus an additional '),
      pattern(/\{1\}/),
      literal(' '),
      family<IrAmount>('amount', { only: ['amount.for-each'] }),
    ),
    ([, objects, , cost, , , , amount]) => ({
      verb: 'counterUnlessPaysAmount',
      args: {
        objects,
        amount,
        fixed: { kind: 'costList', costs: [cost], span: cost.span, rule: cost.rule },
      },
    }),
  ),
});

const HAVE_ID = 'effect.may-have-it-become-in-addition';

/**
 * `effect.may-have-it-become-in-addition`: "you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn" (Shadow
 * Puppeteers; CR 611.2a, 613.1d, 613.1e, 613.4b, 205.3d, 105.3, 608.2d: the controller decides as it resolves). The permanent a trigger is about gets the color and the creature type
 * added to the ones it has, and the base power and toughness, until the end of the turn. The engine's `may` of `setTypes` (additive), `setColors` (additive) and `setPt`. Only "it", one
 * color and one creature type, and "until end of turn". Not read: another subject, no color, no base power and toughness, "in addition to its other types" alone (the colors would be
 * replaced), another duration, no "you may have".
 */
export const EFFECT_MAY_HAVE_IT_BECOME_IN_ADDITION = defineRule<Clauses>({
  id: HAVE_ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.3d (Subtypes)',
    'CR 105.3 (Colors)',
  ],
  examples: [
    'have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn',
    'have it become a blue Elemental with base power and toughness 2/2 in addition to its other colors and types until end of turn',
  ],
  rejects: [
    'have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types',
    'have it become a red Dragon with base power and toughness 4/4 in addition to its other types until end of turn',
    'have it become a red Dragon with base power and toughness 4/4 until end of turn',
    'have it become a Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn',
    'have it become a red Dragon in addition to its other colors and types until end of turn',
    'have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until your next turn',
    'have target creature become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn',
    'you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn',
    'it becomes a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn',
    'have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn and draw a card',
  ],
  parse: single(
    HAVE_ID,
    sequence(
      literal('have '),
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' become a '),
      spanned(sequence(COLOR, literal(' '))),
      spanned(CREATURE_TYPE_LIST),
      literal(' with '),
      BASE_PT(HAVE_ID),
      literal(' in addition to its other colors and types '),
      family<IrDuration>('duration'),
    ),
    ([, subject, , color, types, , basePt, , duration]) => {
      const colors: IrColorSpec = {
        kind: 'colorSpec',
        colors: color.value[0],
        additive: true,
        span: color.span,
        rule: HAVE_ID,
      };
      const typeList: IrTypeList = {
        kind: 'typeList',
        subtypes: types.value,
        additive: true,
        span: types.span,
        rule: HAVE_ID,
      };
      return {
        verb: 'becomes',
        args: { objects: subject, types: typeList, colors, basePt },
        duration,
      };
    },
  ),
});

export const FAE_DOMINION_EFFECT_RULES = [
  EFFECT_COUNTER_UNLESS_PAYS_PLUS,
  EFFECT_MAY_HAVE_IT_BECOME_IN_ADDITION,
].map(quietly);
