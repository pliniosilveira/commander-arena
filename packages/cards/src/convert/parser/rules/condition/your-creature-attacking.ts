/**
 * Condition of Sanwell, Avenger Ace: "an artifact creature you control is attacking" (CR 506.4, 508.1k, 603.4): the controller has an attacking permanent of the kind named.
 */

import { map, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly } from '../registry';

const ID = 'condition.your-permanent-is-attacking';

/**
 * `condition.your-permanent-is-attacking`: "an artifact creature you control is attacking", "a Vehicle you control is attacking" (CR 506.4: a creature that has been declared as an
 * attacker and is still in combat; CR 508.1k). The engine's `controlsAtLeast` of one permanent of the kind with `attacking`, the controller's own. The phrase names its controller
 * ("you control"). Not read: another controller ("an opponent controls ... is attacking"), a plural ("creatures you control are attacking"), "is blocking", "isn't attacking", "attacks".
 */
export const CONDITION_YOUR_PERMANENT_IS_ATTACKING = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 506.4 (Combat Phase)', 'CR 508.1k (Declare Attackers Step)'],
  examples: [
    'an artifact creature you control is attacking',
    'a creature you control is attacking',
    'a Vehicle you control is attacking',
  ],
  rejects: [
    'an artifact creature you control is blocking',
    'an artifact creature you control is not attacking',
    "an artifact creature you control isn't attacking",
    'an artifact creature you control',
    'an artifact creature is attacking',
    'artifact creatures you control are attacking',
    'a creature an opponent controls is attacking',
    'an artifact creature you control is attacking you',
    'an artifact creature you control attacks',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/an? /iu),
      satisfy(map(permanentPhrase(false, 'all'), withoutZone), (f) => f.controller === 'you'),
      pattern(/ is attacking(?![\p{L}\p{N}])(?! you\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    // The condition counts the permanents of its controller, so the filter names no controller (as `condition.control-a`'s does not).
    const { controller: _controller, ...kept } = r.value[1];
    void _controller;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { ...kept, attacking: true },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'control', noun }, span, rule: ID },
      pos: r.pos,
    };
  },
});

/** Quiet: it starts like other conditions ("a", "an"), and must leave the diagnostics of the lines it does not read where they were. */
export const YOUR_PERMANENT_ATTACKING_CONDITION_RULES = [
  quietly(CONDITION_YOUR_PERMANENT_IS_ATTACKING),
];
