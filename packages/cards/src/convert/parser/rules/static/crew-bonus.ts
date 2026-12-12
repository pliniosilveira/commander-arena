/**
 * Static rule of the Buckle Up deck (issue 176): "~ crews Vehicles as though its power were 2 greater." (the Pilot token of Prodigy's Prototype and Shorikai, Genesis Engine; CR 702.122a
 * Crew: tapping creatures with total power N or more; the ability changes the power the creature counts for the cost, not its power).
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';

const ID = 'static.crew-bonus';

/**
 * `static.crew-bonus`: "~ crews Vehicles as though its power were 2 greater." (CR 702.122a, 604.1: a static ability of the creature itself). The same ability as the saddle wording of
 * `static.crew-saddle-bonus` (the engine's `crewSaddleBonus`; Saddle, CR 702.171, reads the same bonus when it is built). A whole number of 1 or more, in digits. The subject is `~` (the
 * card, or the token whose quoted ability it is: "This token" is `~` in the text of the token). Not read: another subject, a number in words, "less", a condition, other words after the
 * number.
 */
export const STATIC_CREW_BONUS = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 702.122a (Crew)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 613.4 (Interaction of Continuous Effects)',
  ],
  examples: [
    '~ crews Vehicles as though its power were 2 greater.',
    '~ crews Vehicles as though its power were 3 greater.',
    '~ crews Vehicles as though its power were 1 greater.',
  ],
  rejects: [
    '~ crews Vehicles as though its power were 2 greater',
    '~ crews Vehicles as though its power were two greater.',
    '~ crews Vehicles as though its power were 2 less.',
    '~ crews Vehicles as though its power were 0 greater.',
    '~ crews Vehicles as though its power were 2 greater if you control a Vehicle.',
    '~ crews Vehicles as though its toughness were 2 greater.',
    '~ crews Vehicles as though its power were 2 greater until end of turn.',
    'Target creature crews Vehicles as though its power were 2 greater.',
    'Creatures you control crew Vehicles as though their power were 2 greater.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/~ crews Vehicles as though its power were ([1-9]\d*) greater\./iu)(ctx, pos);
    if (!r.ok) return r;
    const who: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 1 },
      rule: ID,
    };
    const value: IrStatic = {
      kind: 'static',
      subject: who,
      effects: [{ kind: 'crewSaddleBonus', amount: Number(r.value[1]) }],
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value, pos: r.pos };
  },
});

export const CREW_BONUS_STATIC_RULES = [STATIC_CREW_BONUS].map(quietly);
