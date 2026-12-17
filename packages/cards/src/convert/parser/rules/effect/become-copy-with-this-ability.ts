/**
 * `effect.have-become-copy-with-this-ability`: "have ~ become a copy of another target permanent until your next turn, except it has this ability" (Crystalline Resonance; CR 707.2,
 * 707.9b, 611.2a, 500.1, 613.2a: a layer 1 effect that gives this permanent the copiable values of the other permanent as they are when the ability resolves, except that it also has the
 * ability that is resolving, so a copy of it can do the same again; it ends as the next turn of the controller begins). The engine's `becomeCopy` of this permanent with `withThisAbility`
 * and `untilYourNextTurn`. Not read: another duration, another subject, a target that is not another permanent, another exception, no "this ability".
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.have-become-copy-with-this-ability';

/** "until your next turn" (CR 500.1, 611.2a): the duration family reads only "until end of turn". */
const UNTIL_YOUR_NEXT_TURN = map(
  spanned(pattern(/until your next turn(?![\p{L}\p{N}])/iu)),
  ({ span }): IrDuration => ({ kind: 'duration', scope: 'untilYourNextTurn', span, rule: ID }),
);

export const EFFECT_HAVE_BECOME_COPY_WITH_THIS_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 500.1 (Beginning of Turn)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    'have ~ become a copy of another target permanent until your next turn, except it has this ability',
  ],
  rejects: [
    'have ~ become a copy of another target permanent until your next turn',
    'have ~ become a copy of another target permanent until end of turn, except it has this ability',
    'have ~ become a copy of another target permanent until your next turns, except it has this ability',
    'have ~ become a copy of target permanent until your next turn, except it has this ability',
    'have ~ become a copy of another target permanent until your next turn, except it has haste',
    'have ~ become a copy of another target permanent until your next turn, except its name is ~ and it has this ability',
    'have it become a copy of another target permanent until your next turn, except it has this ability',
    'have ~ become a copy of another target permanent until your next turn, except it has this ability.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // A cheap look ahead, so a text that only starts with "have ~" keeps the closest rule it had before (the corpus reports it).
      pattern(/have (?=(?:~|it) become a copy of )/iu),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' become a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' '),
      UNTIL_YOUR_NEXT_TURN,
      spanned(literal(', except it has this ability')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, objects, , of, , duration, except] = r.value;
    if (of.det !== 'target' || !of.other || of.plural || of.upTo || of.count !== undefined) {
      return fail(ctx, pos);
    }
    const clause = makeClause(
      ID,
      'becomeCopyWithThisAbility',
      { objects, of, withThisAbility: flag(ID, true, except.span) },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

export const BECOME_COPY_WITH_THIS_ABILITY_EFFECT_RULES = [
  EFFECT_HAVE_BECOME_COPY_WITH_THIS_ABILITY,
];
