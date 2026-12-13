/**
 * `noun.permanents-entered-this-turn`: "creatures you control that entered this turn" (Deathleaper, Terror Weapon; CR 400.7, 110.1, 611.3a): a plural group of the permanents that
 * entered the battlefield during this turn and are still the same objects, the subject of a static ability. The group is whatever matches at any moment. The engine's
 * `ObjectFilter.enteredThisTurn`, read from the turn log. Not read: "other", the singular, "target ...", "that entered last turn", "that didn't enter this turn".
 */
import { pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

export const NOUN_PERMANENTS_ENTERED_THIS_TURN = defineRule<IrNoun>({
  id: 'noun.permanents-entered-this-turn',
  family: 'noun',
  leading: [],
  cites: ['CR 400.7 (Zones)', 'CR 110.1 (Permanents)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'creatures you control that entered this turn',
    'nontoken creatures you control that entered this turn',
    'artifacts you control that entered this turn',
  ],
  rejects: [
    'creature you control that entered this turn',
    'creatures you control that entered last turn',
    'creatures you control that entered',
    "creatures you control that didn't enter this turn",
    'other creatures you control that entered this turn',
    'target creatures you control that entered this turn',
    'creatures you control that entered this turn and',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.permanents-entered-this-turn',
    (ctx, pos) => {
      const r = sequence(
        permanentPhrase(true, 'all'),
        pattern(new RegExp(` that entered this turn${BOUNDARY}`, 'iu')),
      )(ctx, pos);
      if (!r.ok) return r;
      const [filter, tail] = r.value;
      return {
        ok: true,
        value: { ...filter, enteredThisTurn: true as const, raw: `${filter.raw}${tail[0]}` },
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const ENTERED_GROUP_NOUN_RULES = [NOUN_PERMANENTS_ENTERED_THIS_TURN];
