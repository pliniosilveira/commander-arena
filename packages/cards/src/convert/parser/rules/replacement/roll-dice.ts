/**
 * Replacement rule of Barbarian Class (Draconic Rage deck): "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll." CR 614.1a, 706.1,
 * 706.6: a replacement effect of the permanent that makes its controller roll one die more for every roll and ignore the lowest roll, which is then considered never to have happened.
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.roll-dice-extra-ignore-lowest`: "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll." (CR 614.1a, 706.6). Not read:
 * another player, another number of extra dice, "ignore the highest", a missing "instead", more after the sentence.
 */
export const REPLACEMENT_ROLL_DICE_EXTRA_IGNORE_LOWEST = defineRule<IrAbility>({
  id: 'replacement.roll-dice-extra-ignore-lowest',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 706.1 (Rolling a Die)',
    'CR 706.6 (Rolling a Die)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.',
  ],
  rejects: [
    'If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll',
    'If you would roll one or more dice, roll that many dice plus one and ignore the lowest roll.',
    'If you would roll one or more dice, instead roll that many dice plus two and ignore the lowest roll.',
    'If you would roll one or more dice, instead roll that many dice plus one and ignore the highest roll.',
    'If an opponent would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.',
    'If you would roll a die, instead roll two dice and ignore the lowest roll.',
    'If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.roll-dice-extra-ignore-lowest';
    const r = literal(
      'if you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'rollDiceExtraIgnoreLowest',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const ROLL_DICE_REPLACEMENT_RULES = [REPLACEMENT_ROLL_DICE_EXTRA_IGNORE_LOWEST].map(quietly);
