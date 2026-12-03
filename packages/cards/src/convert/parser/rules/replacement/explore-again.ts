/**
 * Replacement rule of the Explorers of the Deep deck (issue 136): "If a creature you control would explore, instead it explores, then it explores again." (Topography Tracker;
 * CR 701.44a, 614.1a, 614.5).
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.explore-again';

/**
 * `replacement.explore-again`: "If a creature you control would explore, instead it explores, then it explores again." (CR 701.44a: to explore is an action; CR 614.1a: a replacement effect
 * of the permanent that makes each explore of a creature its controller controls two; CR 614.5: each such effect applies once). Not read: another player's creatures ("an opponent
 * controls"), another permanent than a creature, "explores twice", other words around the comma, a missing period, a condition.
 */
export const REPLACEMENT_EXPLORE_AGAIN = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 701.44a (Explore)',
    'CR 614.1a (Replacement Effects)',
    'CR 614.5 (Replacement Effects)',
  ],
  examples: [
    'If a creature you control would explore, instead it explores, then it explores again.',
  ],
  rejects: [
    'If a creature you control would explore, instead it explores, then it explores again',
    'If a creature an opponent controls would explore, instead it explores, then it explores again.',
    'If a creature you control would explore, instead it explores twice.',
    'If a permanent you control would explore, instead it explores, then it explores again.',
    'If a creature you control would explore, instead it explores, then it explores again. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const text = literal(
      'if a creature you control would explore, instead it explores, then it explores again.',
    )(ctx, pos);
    if (!text.ok) return text;
    const span = { start: pos, end: text.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'exploreAgain',
      args: {},
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: text.pos };
  },
});

export const EXPLORE_AGAIN_REPLACEMENT_RULES = [REPLACEMENT_EXPLORE_AGAIN].map(quietly);
