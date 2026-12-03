/**
 * "Venture into the dungeon." (CR 701.49a-c): the imperative, said of the controller of the spell or ability: the engine's `venture` with `dungeon: 'any'`, whose player
 * chooses the dungeon to enter as the venture resolves when they are in none (CR 701.49a), else goes on in the dungeon they are in.
 */
import { map, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';
import { impliedYou } from './player';

const RULE = 'effect.venture';

/**
 * `effect.venture`: "Venture into the dungeon." with no subject: you venture (CR 701.49). Not read: "venture into Undercity" (CR 701.49d; no card of the corpus says it), a
 * number of times, another player.
 */
export const EFFECT_VENTURE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['venture'],
  cites: ['CR 701.49 (Venture into the Dungeon)', 'CR 309.5 (Dungeons)'],
  examples: ['venture into the dungeon', 'Venture into the dungeon'],
  rejects: [
    'venture into Undercity',
    'venture into the dungeon twice',
    'ventures into the dungeon',
    'venture into a dungeon',
    'venture',
  ],
  parse: (ctx, pos) =>
    map(
      spanned(pattern(/venture into the dungeon(?![\p{L}\p{N}])/iu)),
      ({ span }): Clauses => [makeClause(RULE, 'venture', { player: impliedYou(RULE, pos) }, span)],
    )(ctx, pos),
});
