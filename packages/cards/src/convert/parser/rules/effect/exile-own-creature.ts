/**
 * "Exile a nontoken creature you control." (The War Games; CR 608.2d, 701.13a): a creature chosen as the ability resolves, not a target. The engine's `moveToZone` to exile of a
 * `choose` selector; lowered in `lower/ten-masters.ts`.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-own-nontoken-creature';

export const EFFECT_EXILE_OWN_NONTOKEN_CREATURE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.13a (Exile)'],
  examples: ['exile a nontoken creature you control'],
  rejects: [
    'exile target nontoken creature you control',
    'exile a nontoken creature you control and draw a card',
    'exile a nontoken creature you control until ~ leaves the battlefield',
    'exile a nontoken creature an opponent controls',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/exile a nontoken creature you control(?=\.|$)/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'exileOwnNontokenCreature', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const EXILE_OWN_CREATURE_EFFECT_RULES = [EFFECT_EXILE_OWN_NONTOKEN_CREATURE];
