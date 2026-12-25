/**
 * Effect rules of the Entropic Uprising deck (issue 223): the sacrifice-and-copy of Chain of Vapor and the cascade grant of Yidris, Maelstrom Wielder.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

const THAT_CONTROLLER = 'effect.sacrifice-land-to-copy';

/**
 * `effect.sacrifice-land-to-copy`: "that permanent's controller may sacrifice a land of their choice. If the player does, they may copy ~ and may choose a new target for that
 * copy" (Chain of Vapor, after the return of its target; CR 701.21a, 707.10, 707.10c, 608.2d): the controller of the permanent the sentence before returned (its last-known
 * controller) is asked whether to sacrifice a land, and, when they do, whether to copy this spell; the copy is theirs and they choose its new target. The two sentences are
 * one instruction, kept together by the segmenter. Not read: another permanent, another payment, "you may", a copy with no new target.
 */
export const EFFECT_SACRIFICE_LAND_TO_COPY = defineRule<Clauses>({
  id: THAT_CONTROLLER,
  family: 'effect',
  leading: ['that', 'its'],
  cites: [
    'CR 701.21 (Sacrifice)',
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "that permanent's controller may sacrifice a land of their choice. If the player does, they may copy ~ and may choose a new target for that copy",
  ],
  rejects: [
    "that permanent's controller may sacrifice a creature of their choice. If the player does, they may copy ~ and may choose a new target for that copy",
    "that permanent's controller may sacrifice a land of their choice",
    "that permanent's controller may sacrifice a land of their choice. If the player does, they may copy ~",
    'you may sacrifice a land of your choice. If you do, you may copy ~ and may choose a new target for that copy',
  ],
  parse: single(
    THAT_CONTROLLER,
    sequence(
      family<IrNoun>('noun', { only: ['noun.its-controller'] }),
      pattern(
        new RegExp(
          ` may sacrifice a land of their choice\\. if the player does, they may copy ~ and may choose a new target for that copy${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([controller]) => ({ verb: 'sacrificeLandToCopy', args: { controller } }),
  ),
});

const PAY_TO_COPY = 'effect.pay-to-copy';

/**
 * `effect.pay-to-copy`: "that player or that permanent's controller may pay {R}{R}. If the player does, they may copy ~ and may choose a new target for that copy" (Chain
 * Lightning, after its damage; CR 118.3, 608.2c, 707.10, 707.10c): the player the target of the sentence before is, or the controller of the permanent it is, is asked to pay
 * and, when they do, whether to copy this spell; the copy is theirs and they choose its new target. The two sentences are one instruction. Not read: another payer, a cost
 * that is not mana, a copy with no new target.
 */
export const EFFECT_PAY_TO_COPY = defineRule<Clauses>({
  id: PAY_TO_COPY,
  family: 'effect',
  leading: ['that'],
  cites: ['CR 118.3 (Costs)', 'CR 707.10 (Copying Objects)', 'CR 707.10c (Copying Objects)'],
  examples: [
    "that player or that permanent's controller may pay {R}{R}. If the player does, they may copy ~ and may choose a new target for that copy",
  ],
  rejects: [
    "that player or that permanent's controller may pay {R}{R}",
    "that player or that permanent's controller may pay {R}{R}. If the player does, they may copy ~",
    "that player or that permanent's controller may pay {X}. If the player does, they may copy ~ and may choose a new target for that copy",
    'you may pay {R}{R}. If you do, you may copy ~ and may choose a new target for that copy',
  ],
  parse: single(
    PAY_TO_COPY,
    sequence(
      pattern(/that player or that permanent[’']s controller may pay /iuy),
      MANA_COST,
      pattern(
        new RegExp(
          `\\. if the player does, they may copy ~ and may choose a new target for that copy${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ([, cost]) => ({
      verb: 'payToCopy',
      args: {
        cost: { kind: 'costList', costs: [cost], raw: '', span: cost.span, rule: PAY_TO_COPY },
      },
    }),
  ),
});

const CASCADE_ID = 'effect.spells-from-hand-gain-cascade';

/**
 * `effect.spells-from-hand-gain-cascade`: "as you cast spells from your hand this turn, they gain cascade" (Yidris, Maelstrom Wielder; CR 702.85a, 702.85c, 611.2a, 514.2): every
 * spell the controller casts from their hand until the turn ends has cascade, once more for each time the ability has resolved. Not read: another zone, another keyword, another
 * duration, a kind of spell.
 */
export const EFFECT_SPELLS_FROM_HAND_GAIN_CASCADE = defineRule<Clauses>({
  id: CASCADE_ID,
  family: 'effect',
  leading: ['as'],
  cites: ['CR 702.85a (Cascade)', 'CR 702.85c (Cascade)', 'CR 611.2a (Continuous Effects)'],
  examples: ['as you cast spells from your hand this turn, they gain cascade'],
  rejects: [
    'as you cast spells from your hand, they gain cascade',
    'as you cast spells this turn, they gain cascade',
    'as you cast spells from your hand this turn, they gain storm',
    'as you cast creature spells from your hand this turn, they gain cascade',
    'as you cast spells from your graveyard this turn, they gain cascade',
  ],
  parse: single(
    CASCADE_ID,
    sequence(
      literal('as you cast spells from your hand this turn, they gain cascade'),
      pattern(new RegExp(BOUNDARY, 'iu')),
    ),
    () => ({ verb: 'nextSpellModifier', args: {} }),
  ),
});

export const ENTROPIC_EFFECT_RULES = [
  EFFECT_SACRIFICE_LAND_TO_COPY,
  EFFECT_PAY_TO_COPY,
  EFFECT_SPELLS_FROM_HAND_GAIN_CASCADE,
];
