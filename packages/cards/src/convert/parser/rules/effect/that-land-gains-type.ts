/**
 * `effect.that-land-gains-basic-type`: "That land becomes an Island in addition to its other types." (The Legend of Kyoshi; CR 205.3i, 305.6, 305.7, 608.2c, 611.2a, 613.1d): the land an
 * instruction before it named also has that basic land type (and so its mana ability), for good, and keeps everything else. The engine's additive `setTypes` with no duration. Not read:
 * "target land", another card kind, a type that is not a basic land type, "a ... land", a duration, "instead of".
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun, IrTypeList } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.that-land-gains-basic-type';

export const EFFECT_THAT_LAND_GAINS_BASIC_TYPE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 205.3i (Subtypes)',
    'CR 305.6 (Basic Land Types)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    'that land becomes an Island in addition to its other types',
    'that land becomes a Forest in addition to its other types',
  ],
  rejects: [
    'target land becomes an Island in addition to its other types',
    'that land becomes a Gate in addition to its other types',
    'that land becomes an Island in addition to its other types until end of turn',
    'that land becomes an Island',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      spanned(
        pattern(
          / becomes an? (Plains|Island|Swamp|Mountain|Forest) in addition to its other types(?![\p{L}\p{N}])(?! until)/u,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, type] = r.value;
    if (!/^that land$/iu.test(subject.filter.raw)) return fail(ctx, pos);
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: [type.value[1] as string],
      additive: true,
      lasting: true,
      span: type.span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'becomes', { objects: subject, types }, type.span)],
      pos: r.pos,
    };
  },
});
