/**
 * The two sentences after "Choose a color." that shield a creature from that color (Skrelv, Defector Mite): the toxic and hexproof it gains, and the creatures of the color
 * that can't block it. Both read the color a `chooseColor` of the same resolution chose (CR 608.2d), so the lowering refuses them without one.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { GAIN_SUBJECTS } from './pump';

const GAINS = 'effect.gain-toxic-hexproof-chosen-color';
const EVADES = 'effect.cant-be-blocked-by-chosen-color';

/**
 * `effect.gain-toxic-hexproof-chosen-color`: "another target creature you control gains toxic 1 and hexproof from that color until end of turn" (CR 702.164a, 702.11d, 611.2a). Not read:
 * another order of the two, another quality, a group, another duration.
 */
export const EFFECT_GAIN_TOXIC_HEXPROOF = defineRule<Clauses>({
  id: GAINS,
  family: 'effect',
  leading: ['another', 'target'],
  cites: [
    'CR 702.164a (Toxic)',
    'CR 702.11d (Hexproof)',
    'CR 608.2d (Resolving Spells)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'another target creature you control gains toxic 1 and hexproof from that color until end of turn',
    'target creature gains toxic 2 and hexproof from that color until end of turn',
  ],
  rejects: [
    'another target creature you control gains toxic 1 and hexproof from that color',
    'another target creature you control gains toxic 1 and hexproof from red until end of turn',
    'another target creature you control gains toxic 1 until end of turn',
    'another target creature you control gains hexproof from that color until end of turn',
    'target creatures gain toxic 1 and hexproof from that color until end of turn',
    'another target creature you control gains toxic 1 and protection from that color until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: GAIN_SUBJECTS }),
      literal(' gains toxic '),
      spanned(pattern(/[1-9]\d*/u)),
      pattern(new RegExp(` and hexproof from that color until end of turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , count] = r.value;
    if (subject.plural) return { ok: false, pos, expected: ['a single creature'] };
    const clause = makeClause(
      GAINS,
      'shieldFromChosenColor',
      {
        objects: subject,
        count: {
          kind: 'number',
          value: Number(count.value),
          span: count.span,
        },
      },
      count.span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

/**
 * `effect.cant-be-blocked-by-chosen-color`: "it can't be blocked by creatures of that color this turn" (CR 509.1b, 611.2a). Not read: another filter, another duration.
 */
export const EFFECT_CANT_BE_BLOCKED_BY_CHOSEN_COLOR = defineRule<Clauses>({
  id: EVADES,
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 509.1b (Declare Blockers Step)',
    'CR 608.2d (Resolving Spells)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: ["it can't be blocked by creatures of that color this turn"],
  rejects: [
    "it can't be blocked by creatures of that color",
    "it can't be blocked by creatures of that color until your next turn",
    "it can't be blocked by creatures this turn",
    "it can't be blocked this turn",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(family<IrNoun>('noun', { only: ['noun.it'] })),
      pattern(
        new RegExp(` can['’]t be blocked by creatures of that color this turn${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject] = r.value;
    return {
      ok: true,
      value: [makeClause(EVADES, 'evadeChosenColor', { objects: subject.value }, subject.span)],
      pos: r.pos,
    };
  },
});

export const CHOSEN_COLOR_SHIELD_EFFECT_RULES = [
  EFFECT_GAIN_TOXIC_HEXPROOF,
  EFFECT_CANT_BE_BLOCKED_BY_CHOSEN_COLOR,
];
