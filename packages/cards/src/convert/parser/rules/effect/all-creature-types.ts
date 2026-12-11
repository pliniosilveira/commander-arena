/**
 * Effect rule of the Everyone's Invited deck (issue 142, group 1): "Target creature gains all creature types until end of turn", "Target creature gets +3/-3 and loses all
 * creature types until end of turn", "Creatures target player controls get +0/+1 and gain all creature types until end of turn" (CR 205.3m, 613.1d, 611.2a, 611.2c).
 */
import { fail, literal, optional, pattern, sequence } from '../../combinators';
import type { IrClause, IrDuration, IrNoun, IrPtChange } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';
import { GAIN_SUBJECTS, PLURAL_STARTS, ptChange } from './pump';

const ID = 'effect.gain-lose-all-creature-types';

/** One object (the source, a target, "it", "that creature") or a group the plain phrase or "creatures target player controls" names. */
const SUBJECTS = [...GAIN_SUBJECTS, 'noun.plain-permanents', 'noun.group-of-target-player'];

/**
 * `effect.gain-lose-all-creature-types`: the objects an instruction names gain or lose every creature type for a duration, after a change of power and toughness when the text
 * has one: "target creature gains all creature types until end of turn", "target creature loses all creature types until end of turn", "target creature gets +3/-3 and loses
 * all creature types until end of turn", "creatures target player controls get +0/+1 and gain all creature types until end of turn". One continuous effect in layer 4 (the engine's
 * `setTypes` with `allCreatureTypes` or `loseCreatureTypes`, CR 205.3m, 613.1d) and one in layer 7c for the change, over the objects the selector names as the effect resolves
 * (CR 611.2c); the one target is chosen once for both. Not read: a verb that does not agree with the subject, "all creature type", another kind of type ("all land types"), no
 * duration (except one object that gains them: no duration, so for good, CR 611.2a, "Up to one target creature gains all creature types."), a duration other than
 * "until end of turn", other words after the duration, a change of power and toughness after the types.
 */
export const EFFECT_GAIN_LOSE_ALL_CREATURE_TYPES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: [
    '~',
    'target',
    'up',
    'another',
    'it',
    'enchanted',
    'equipped',
    'that',
    ...PLURAL_STARTS,
  ],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'target creature gains all creature types until end of turn',
    'target creature loses all creature types until end of turn',
    'target creature gets +3/-3 and loses all creature types until end of turn',
    'target creature gets +1/+1 and gains all creature types until end of turn',
    'creatures target player controls get +0/+1 and gain all creature types until end of turn',
    'creatures you control gain all creature types until end of turn',
    'creatures you control lose all creature types until end of turn',
    '~ gains all creature types until end of turn',
    'target creature gains all creature types',
    'up to one target creature gains all creature types',
  ],
  rejects: [
    'target creature gains all creature types until your next turn',
    'target creature loses all creature types',
    'target creature gains all creature types and gets +1/+1',
    'target creature gets +1/+1 and gains all creature types',
    'creatures you control gain all creature types',
    'target creature gain all creature types until end of turn',
    'target creature gains all creature type until end of turn',
    'target creature gains all land types until end of turn',
    'target creature loses all creature types and gains flying until end of turn',
    'target creature gains all creature types until end of turn and draw a card',
    'target creature gains all creature types and gets +1/+1 until end of turn',
    'target creature gets +1/+1 until end of turn',
    'target creature gets +3/-3 and lose all creature types until end of turn',
    'creatures you control gains all creature types until end of turn',
    'creatures you control get +1/+1 and gains all creature types until end of turn',
    'target creatures gain all creature types until end of turn',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: SUBJECTS })(ctx, pos);
    if (!subject.ok) return subject;
    const plural = subject.value.plural;
    const pumped = optional(
      sequence(literal(plural ? ' get ' : ' gets '), ptChange(ID), literal(' and')),
      null,
    )(ctx, subject.pos);
    if (!pumped.ok) return pumped;
    const verb = pattern(
      plural
        ? / (gain|lose) all creature types(?= |\.|$)/u
        : / (gains|loses) all creature types(?= |\.|$)/u,
    )(ctx, pumped.pos);
    if (!verb.ok) return verb;
    const gains = (verb.value[1] ?? '').startsWith('gain');
    const spaced = literal(' ')(ctx, verb.pos);
    const stated = spaced.ok ? family<IrDuration>('duration')(ctx, spaced.pos) : spaced;
    // CR 611.2a: one object that "gains all creature types" with no duration stated keeps them for good (the reminder says "This effect doesn't end."): nothing follows it and no
    // change of power and toughness comes with it (a duration after "and gets" would be the one of both).
    const lasting =
      !stated.ok &&
      !plural &&
      gains &&
      pumped.value === null &&
      /^(?:\.|$)/u.test(ctx.text.slice(verb.pos));
    if (!stated.ok && !lasting) return fail(ctx, pos);
    const duration: IrDuration | undefined = stated.ok ? stated.value : undefined;
    const endPos = stated.ok ? stated.pos : verb.pos;
    const pt: IrPtChange | null = pumped.value === null ? null : pumped.value[1];
    const clauses: IrClause[] = [];
    if (pt !== null) {
      clauses.push({
        ...makeClause(ID, 'modifyPt', { objects: subject.value, pt }, pt.span),
        ...(duration === undefined ? {} : { duration }),
        connector: 'and',
      });
    }
    clauses.push({
      ...makeClause(
        ID,
        gains ? 'gainAllCreatureTypes' : 'loseAllCreatureTypes',
        { objects: subject.value },
        { start: pumped.pos, end: verb.pos },
      ),
      ...(duration === undefined ? {} : { duration }),
    });
    return { ok: true, value: clauses, pos: endPos };
  },
});

export const ALL_CREATURE_TYPES_RULES = [EFFECT_GAIN_LOSE_ALL_CREATURE_TYPES];
