/**
 * Effect rules of the Bard deck support issue (issue 937): Tasha's Hideous Laughter, Court of Cunning, The Eagles Are Coming!, Nerd Rage and Echo, Perceptive Prodigy. The lowerings are
 * in `lower/bard-misc.ts`.
 *
 * - `effect.each-player-exiles-until-total-mana-value`: "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater."
 *   (CR 701.13, 202.3, 101.4). The engine's `exileUntilFound` with `totalManaValue`.
 *
 * Quiet, like the effect rules that share their first words with them ("each"): a line these rules do not read stops where it always did. Their matches are recorded as usual.
 */
import { pattern } from '../../combinators';
import type { IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const TOTAL_ID = 'effect.each-player-exiles-until-total-mana-value';

/**
 * `effect.each-player-exiles-until-total-mana-value`: "each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater"
 * (Tasha's Hideous Laughter; CR 701.13, 202.3, 101.4): each player the text names exiles from their own library, one card at a time, until the mana values of the cards they exiled
 * add up to the number or more, or until the library is empty. Not read: another player ("target opponent"), another comparison ("or less"), a number that is not written in digits,
 * a trailing instruction in the same clause ("and ...").
 */
export const EFFECT_EACH_PLAYER_EXILES_UNTIL_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: TOTAL_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 701.13 (Exile)', 'CR 202.3 (Mana Value)', 'CR 101.4 (Golden Rules)'],
  examples: [
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'each player exiles cards from the top of their library until that player has exiled cards with total mana value 7 or greater',
  ],
  rejects: [
    'target opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or less',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 0 or greater',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value X or greater',
    'each opponent exiles cards from the top of their library until they exile a nonland card',
    'each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each (player|opponent) exiles cards from the top of their library until that player has exiled cards with total mana value ([1-9]\d*) or greater(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const clause: IrClause = makeClause(
      TOTAL_ID,
      'exileUntilTotalManaValue',
      {
        total: number(Number(r.value[2]), span),
        ...(r.value[1]?.toLowerCase() === 'opponent'
          ? { opponents: flag(TOTAL_ID, true, span) }
          : {}),
      },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const BARD_MISC_EFFECT_RULES = [quietly(EFFECT_EACH_PLAYER_EXILES_UNTIL_TOTAL_MANA_VALUE)];
