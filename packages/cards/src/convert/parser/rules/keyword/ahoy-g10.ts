/**
 * Keyword rule of group 10 of the Ahoy Mateys deck: "Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand." (Arm-Mounted Anchor).
 */
import { literal, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrCondition, IrCost, IrKeyword, IrRestriction } from '../../ir/types';
import { defineRule, family, node } from '../registry';

/**
 * Looks ahead, without reading and without recording how far it got: the rule is for an equip cost that a following sentence reduces, so for any other equip text it must refuse
 * as if it were not there. Otherwise it would tie with the plain equip rules on the furthest position read and become the `closestRule` of every unread equip text (`Equip {X}`,
 * a restricted equip).
 */
const ONLY_WITH_A_COST_REDUCTION_SENTENCE: Parser<null> = (ctx, pos) => {
  const ahead = /equip [^.]*\. this ability costs /iy;
  ahead.lastIndex = pos;
  return ahead.test(ctx.text) ? { ok: true, value: null, pos } : { ok: false };
};

/** The same look-ahead for the reduction by the power of the target (Belt of Giant Strength): the cost is followed by a sentence that says "{X} less ... where X is the power". */
const ONLY_WITH_A_TARGET_POWER_REDUCTION: Parser<null> = (ctx, pos) => {
  const ahead = /equip [^.]*\. this ability costs \{X\} less to activate, where X is /iy;
  ahead.lastIndex = pos;
  return ahead.test(ctx.text) ? { ok: true, value: null, pos } : { ok: false };
};

/**
 * `keyword.equip-cost-reduced`: "Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand." (CR 702.6a: "Equip [cost]" is an activated ability; CR
 * 601.2f, 602.2b, 118.7: its cost is worked out as it is activated, so a reduction that depends on the game is read then). The equip keyword with a plain mana cost, and the reduction
 * of its ability by a number of generic mana while a condition holds (the sentence of `restriction.cost-reduction`): the engine's `equip` with `costReducedIf`. Not read: another
 * cost, a reduction that is not generic mana, a missing period after the cost, a second sentence that is not a reduction.
 */
export const KEYWORD_EQUIP_COST_REDUCED = defineRule<readonly IrKeyword[]>({
  id: 'keyword.equip-cost-reduced',
  family: 'keyword',
  leading: ['equip'],
  cites: [
    'CR 702.6a (Equip)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.7 (Costs)',
  ],
  examples: [
    'Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand.',
    'equip {3}. this ability costs {1} less to activate if you control a commander.',
  ],
  rejects: [
    'Equip {2}',
    'Equip {2}.',
    'Equip {2} This ability costs {2} less to activate if you control a commander.',
    'Equip {2}. This ability costs {2} less to activate if you control a commander',
    'Equip {2}. This ability costs {G} less to activate if you control a commander.',
    'Equip {2}. This ability costs {2} more to activate if you control a commander.',
    'Equip {2}. This ability costs {2} less to activate.',
    'Equip {X}. This ability costs {2} less to activate if you control a commander.',
    'Equip—Pay 2 life. This ability costs {2} less to activate if you control a commander.',
  ],
  parse: map(
    node<{ cost: IrCost; reduction: IrRestriction }, IrKeyword>(
      'keyword.equip-cost-reduced',
      map(
        sequence(
          ONLY_WITH_A_COST_REDUCTION_SENTENCE,
          literal('equip '),
          family<IrCost>('cost', { only: ['cost.mana'] }),
          literal('. '),
          family<IrRestriction>('restriction', { only: ['restriction.cost-reduction'] }),
        ),
        ([, , cost, , reduction]) => ({ cost, reduction }),
      ),
      ({ cost, reduction }) => ({
        kind: 'keyword',
        name: 'equip',
        params: [],
        cost: [cost],
        ...(reduction.costReduction === undefined
          ? {}
          : {
              costReducedIf: {
                amount: reduction.costReduction.amount,
                condition: reduction.costReduction.condition as IrCondition,
              },
            }),
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.equip-cost-reduced-by-target-power`: "Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets." (Belt of Giant Strength; CR 702.6a,
 * 601.2c, 601.2f, 602.2b, 208.1): the equip keyword with a plain mana cost, and the reduction of its ability by the power of the creature chosen as its target, worked out once the target
 * is chosen: the engine's `equip` with `costReducedByTargetPower`. Not read: another cost, "{1}" or another amount instead of {X}, another stat ("toughness"), "the creature you control",
 * no period, a trailing sentence, "more".
 */
export const KEYWORD_EQUIP_COST_REDUCED_BY_TARGET_POWER = defineRule<readonly IrKeyword[]>({
  id: 'keyword.equip-cost-reduced-by-target-power',
  family: 'keyword',
  leading: ['equip'],
  cites: [
    'CR 702.6a (Equip)',
    'CR 601.2c (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 208.1 (Power and Toughness)',
  ],
  examples: [
    'Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets.',
    'equip {6}. this ability costs {X} less to activate, where X is the power of the creature it targets.',
  ],
  rejects: [
    'Equip {10}',
    'Equip {10}. This ability costs {X} less to activate, where X is the toughness of the creature it targets.',
    'Equip {10}. This ability costs {1} less to activate, where X is the power of the creature it targets.',
    'Equip {10}. This ability costs {X} more to activate, where X is the power of the creature it targets.',
    'Equip {10}. This ability costs {X} less to activate, where X is the power of the creature you control.',
    'Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets',
    'Equip {X}. This ability costs {X} less to activate, where X is the power of the creature it targets.',
    'Equip—Pay 2 life. This ability costs {X} less to activate, where X is the power of the creature it targets.',
  ],
  parse: map(
    node<{ cost: IrCost }, IrKeyword>(
      'keyword.equip-cost-reduced-by-target-power',
      map(
        sequence(
          ONLY_WITH_A_TARGET_POWER_REDUCTION,
          literal('equip '),
          family<IrCost>('cost', { only: ['cost.mana'] }),
          literal('. '),
          pattern(
            /this ability costs \{X\} less to activate, where X is the power of the creature it targets\./iu,
          ),
        ),
        ([, , cost]) => ({ cost }),
      ),
      ({ cost }) => ({
        kind: 'keyword',
        name: 'equip',
        params: [],
        cost: [cost],
        costReducedByTargetPower: true,
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.equip-cost-reduced-by-target-colors`: "Equip {4}. This ability costs {1} less to activate for each color of the creature it targets." (Dragonfire Blade; CR 702.6a, 601.2f, 105.2):
 * the equip keyword with a mana cost and the engine's `costReducedByTargetColors`. Not read: another amount, another quality, no period.
 */
export const KEYWORD_EQUIP_COST_REDUCED_BY_TARGET_COLORS = defineRule<readonly IrKeyword[]>({
  id: 'keyword.equip-cost-reduced-by-target-colors',
  family: 'keyword',
  leading: ['equip'],
  cites: ['CR 702.6a (Equip)', 'CR 601.2f (Casting Spells)', 'CR 105.2 (Colors)'],
  examples: [
    'Equip {4}. This ability costs {1} less to activate for each color of the creature it targets.',
  ],
  rejects: [
    'Equip {4}. This ability costs {2} less to activate for each color of the creature it targets.',
    'Equip {4}. This ability costs {1} more to activate for each color of the creature it targets.',
    'Equip {4}. This ability costs {1} less to activate for each color of the creature you control.',
    'Equip {4}. This ability costs {1} less to activate for each color of the creature it targets',
  ],
  parse: map(
    node<{ cost: IrCost }, IrKeyword>(
      'keyword.equip-cost-reduced-by-target-colors',
      map(
        sequence(
          // Looked at first, so that a plain equip line that stops names `keyword.equip`, not this rule.
          pattern(/(?=equip [^.]*\. this ability costs \{1\} less to activate for each color)/iu),
          literal('equip '),
          family<IrCost>('cost', { only: ['cost.mana'] }),
          literal('. '),
          pattern(
            /this ability costs \{1\} less to activate for each color of the creature it targets\./iu,
          ),
        ),
        ([, , cost]) => ({ cost }),
      ),
      ({ cost }) => ({
        kind: 'keyword',
        name: 'equip',
        params: [],
        cost: [cost],
        costReducedByTargetColors: true,
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const AHOY_G10_KEYWORD_RULES = [
  KEYWORD_EQUIP_COST_REDUCED,
  KEYWORD_EQUIP_COST_REDUCED_BY_TARGET_POWER,
  KEYWORD_EQUIP_COST_REDUCED_BY_TARGET_COLORS,
];
