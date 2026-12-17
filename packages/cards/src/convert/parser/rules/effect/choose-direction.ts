/**
 * `effect.choose-direction`: "choose left or right" (Mystic Barrier; CR 101.4, 607.2a): the controller chooses a direction, which the permanent remembers for its static ability that reads
 * "the last chosen direction". The engine's `chooseOne` of two `rememberDirection`. Only in an ability of a permanent. Not read: Teyo's sentence that goes on with an effect of its own
 * (`effect.choose-direction-attack-nearest`), another pair of choices.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-direction';

export const EFFECT_CHOOSE_DIRECTION = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 101.4 (General)', 'CR 607.2a (Linked Abilities)'],
  examples: ['choose left or right'],
  rejects: ['choose left or up', 'choose right or left', 'choose left'],
  parse: (ctx, pos) => {
    const r = pattern(/choose left or right(?![\p{L}\p{N}])(?!\. until)/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'chooseDirection', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
