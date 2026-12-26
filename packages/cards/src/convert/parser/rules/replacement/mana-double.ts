/**
 * Replacement rule of "If you tap a permanent for mana, it produces twice as much of that mana instead." (Mana Reflection; CR 106.12, 614.1a, 614.5): a replacement effect of the
 * permanent that makes the mana its controller's permanents produce when they are tapped for mana twice as much.
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.mana-double';

/**
 * `replacement.mana-double`: "If you tap a permanent for mana, it produces twice (three times) as much of that mana instead." (CR 106.12: tapping a permanent for mana is activating its mana
 * ability with {T} in the cost; CR 614.1a: a replacement effect; CR 614.5: each such effect applies once). The player is the controller of the permanent. Not read: another player
 * ("If an opponent taps a permanent for mana"), a kind of permanent ("a land"), another number of times, a condition, a missing period.
 */
export const REPLACEMENT_MANA_DOUBLE = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 106.12 (Mana)', 'CR 614.1a (Replacement Effects)', 'CR 614.5 (Replacement Effects)'],
  examples: [
    'If you tap a permanent for mana, it produces twice as much of that mana instead.',
    'If you tap a permanent for mana, it produces three times as much of that mana instead.',
  ],
  rejects: [
    'If you tap a permanent for mana, it produces twice as much of that mana instead',
    'If you tap a land for mana, it produces twice as much of that mana instead.',
    'If an opponent taps a permanent for mana, it produces twice as much of that mana instead.',
    'If you tap a permanent for mana, it produces four times as much of that mana instead.',
    'If you tap a permanent for mana, it produces twice as much of that mana.',
    'If you tap a permanent for mana, it produces twice as much of that mana instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const text = pattern(
      /if you tap a permanent for mana, it produces (twice|three times) as much of that mana instead\./iu,
    )(ctx, pos);
    if (!text.ok) return text;
    const triple = text.value[1]?.toLowerCase() === 'three times';
    const span = { start: pos, end: text.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: triple ? 'manaTriple' : 'manaDouble',
      args: {},
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: text.pos };
  },
});

export const MANA_DOUBLE_REPLACEMENT_RULES = [REPLACEMENT_MANA_DOUBLE].map(quietly);
