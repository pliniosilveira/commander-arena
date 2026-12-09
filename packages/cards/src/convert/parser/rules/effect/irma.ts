/**
 * `effect.becomes-copy-up-to-one-keeping-this-ability`: "~ becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability" (Irma,
 * Part-Time Mutant; CR 707.2, 707.9a, 707.9b, 613.2a, 115.1: this permanent gets the copiable values of the target, as they are when the instruction runs, for good; it keeps its name
 * and has the ability that is resolving besides; with no target chosen nothing is copied). The engine's `becomeCopy` with `keepName` and `withThisAbility`. Not read: a duration, another
 * subject, another exception, a name that is not the card's own, a copied object that is not a target, no "this ability".
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-copy-up-to-one-keeping-this-ability';

export const EFFECT_BECOMES_COPY_UP_TO_ONE_KEEPING_THIS_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    '~ becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability',
    '~ becomes a copy of up to one other target creature you control, except his name is ~ and he has this ability',
  ],
  rejects: [
    '~ becomes a copy of up to one other target creature you control, except her name is ~',
    '~ becomes a copy of up to one other target creature you control, except she has this ability',
    '~ becomes a copy of up to one other target creature you control until end of turn, except her name is ~ and she has this ability',
    '~ becomes a copy of up to one other target creature you control, except her name is Bob and she has this ability',
    '~ becomes a copy of up to one other target creature you control, except her name is ~ and he has this ability',
    '~ becomes a copy of that creature, except her name is ~ and she has this ability',
    '~ becomes a copy of up to one other target creature you control, except her name is ~ and she has vigilance and this ability',
    'it becomes a copy of up to one other target creature you control, except her name is ~ and she has this ability',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      spanned(
        pattern(/, except (?:her name is ~ and she|his name is ~ and he) has this ability/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, , of, except] = r.value;
    if (of.det !== 'target') return fail(ctx, pos);
    const flag: IrArg = { kind: 'flag', value: true, span: except.span, rule: ID };
    const clause = makeClause(
      ID,
      'becomeCopyItKeepingAbility',
      { objects, of, keepName: flag, thisAbility: flag },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const IRMA_EFFECT_RULES = [EFFECT_BECOMES_COPY_UP_TO_ONE_KEEPING_THIS_ABILITY];
