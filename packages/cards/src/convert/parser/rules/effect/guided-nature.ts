/**
 * Effect rules of the Guided by Nature deck (issue 219).
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-player-chooses-type-returns-cards';

/**
 * `effect.each-player-chooses-type-returns-cards`: "each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand" (Grave Sifter; CR 101.4,
 * 205.3m, 608.2d): each player chooses a type, then any number of their own graveyard cards of it; the engine's `chooseCreatureType` of every player and `eachPlayerReturnsFromGraveyard`.
 * Not read: "each opponent", another zone, a number of cards.
 */
export const EFFECT_EACH_PLAYER_CHOOSES_TYPE_RETURNS_CARDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (General)',
    'CR 205.3m (Creature Types)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand',
  ],
  rejects: [
    'each player chooses a creature type',
    'each opponent chooses a creature type and returns any number of cards of that type from their graveyard to their hand',
    'each player chooses a creature type and returns a card of that type from their graveyard to their hand',
    'each player chooses a creature type and returns any number of cards of that type from their graveyard to the battlefield',
    'each player chooses a creature type and returns any number of creature cards of that type from their graveyard to their hand',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'eachPlayerChoosesTypeReturnsCards', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
