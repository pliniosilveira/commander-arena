/**
 * Effect rule of "Target player draws cards equal to half the number of cards in their library and loses half their life. Round up each time." (Peer into the Abyss): the
 * closing sentence says how both halves before it round, so `segment.ts` reads the two sentences as one.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.player-draws-and-loses-half`: "target player draws cards equal to half the number of cards in their library and loses half their life. Round up each time" (CR 107.1a:
 * the rounding of a fraction is stated; CR 121.1, 119.3; CR 608.2c: in the order written, the library counted as the draw comes up and the life total as the loss does). A
 * target player or opponent, both halves, and one closing "Round up" or "Round down" that applies to both. Not read: one of the halves alone with no rounding, "you".
 */
export const EFFECT_PLAYER_DRAWS_AND_LOSES_HALF = defineRule<Clauses>({
  id: 'effect.player-draws-and-loses-half',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 107.1a (Numbers and Symbols)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'target player draws cards equal to half the number of cards in their library and loses half their life. Round up each time',
    'target opponent draws cards equal to half the number of cards in their library and loses half their life. Round down each time',
  ],
  rejects: [
    'target player draws cards equal to half the number of cards in their library and loses half their life',
    'target player draws cards equal to half the number of cards in their library. Round up each time',
    'target creature draws cards equal to half the number of cards in their library and loses half their life. Round up each time',
    'target player draws cards equal to half the number of cards in their graveyard and loses half their life. Round up each time',
    'target player draws cards equal to half the number of cards in their library and gains half their life. Round up each time',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det === 'target'),
        pattern(
          / draws cards equal to half the number of cards in their library and loses half their life\. Round (up|down) each time(?![\p{L}\p{N}])/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value, span } = r.value;
    const [player, words] = value;
    const round = (words[1] ?? '').toLowerCase() as 'up' | 'down';
    const clauses: Clauses = [
      makeClause(
        'effect.player-draws-and-loses-half',
        'draw',
        {
          player,
          amount: { kind: 'half', of: { kind: 'cardsInLibraryOf', of: player, span }, round, span },
        },
        span,
      ),
      makeClause(
        'effect.player-draws-and-loses-half',
        'loseLife',
        {
          player,
          amount: { kind: 'half', of: { kind: 'lifeTotalOf', of: player, span }, round, span },
        },
        span,
      ),
    ];
    return { ok: true, value: clauses, pos: r.pos };
  },
});

export const PLAYER_HALF_EFFECT_RULES = [EFFECT_PLAYER_DRAWS_AND_LOSES_HALF];
