/**
 * Effect rules of Multiple Choice: "you may choose a player. They return a creature they control to its owner's hand." (CR 608.2d, 102.1, 101.4). The controller chooses any player
 * still in the game as the spell resolves; that player, not the controller, chooses the creature they return. The engine's `choosePlayer` (`among: 'player'`), and a `moveToZone` of
 * a `choose` made by the chosen player (`lower/choose-a-player.ts`).
 */
import { pattern } from '../../combinators';
import type { IrArg, Span } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const CHOOSE_ID = 'effect.you-may-choose-a-player';
const RETURNS_ID = 'effect.chosen-player-returns';

const flag = (id: string, value: boolean, span: Span): IrArg => ({
  kind: 'flag',
  value,
  span,
  rule: id,
});

/**
 * `effect.you-may-choose-a-player`: "you may choose a player" (CR 608.2d: the controller of the effect may choose as it resolves; CR 102.1: a player is anyone in the game, the
 * controller too). The player is what "they" means in the sentence after it. The bare "choose a player" is `effect.choose-a-player` (a mana ability). Not read: an opponent, a rule for
 * the choice ("with the most life"), a number of players, "target player", more words after it.
 */
export const EFFECT_YOU_MAY_CHOOSE_A_PLAYER = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 102.1 (Players)'],
  examples: ['you may choose a player', 'You may choose a player'],
  rejects: [
    'choose a player',
    'you may choose an opponent',
    'you may choose two players',
    'you may choose a player with the most life',
    'you may choose target player',
    'you may choose a player at random',
    'you may choose a player and draw a card',
    'you may choose a player who controls a creature',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/you may choose a player(?![\p{L}\p{N}]| at | with | who | and )/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const { span } = r.value;
    return {
      ok: true,
      value: [makeClause(CHOOSE_ID, 'mayChooseAnyPlayer', {}, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.chosen-player-returns`: "they return a creature they control to its owner's hand" (CR 608.2d, 101.4, 701.21a's wording for a return): the player an earlier instruction
 * chose chooses among their own permanents. The lowering reads it only after "choose a player". Not read: another number of permanents, "target", another zone, "their owner's
 * hand", another tail, "each".
 */
export const EFFECT_CHOSEN_PLAYER_RETURNS = defineRule<Clauses>({
  id: RETURNS_ID,
  family: 'effect',
  leading: ['they'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 101.4 (Players)'],
  examples: [
    "they return a creature they control to its owner's hand",
    "they return a nonland permanent they control to its owner's hand",
  ],
  rejects: [
    "they return two creatures they control to its owner's hand",
    "they return target creature they control to its owner's hand",
    "they return a creature they control to their owner's hand",
    'they return a creature they control to the top of their library',
    "they return a creature they control to its owner's hand, then discard a card",
    "they return a creature to its owner's hand",
    "each player returns a creature they control to its owner's hand",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /they return an? (nonland permanent|creature|permanent) they control to its owner['’]s hand(?![\p{L}\p{N},])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span, value: m } = r.value;
    const what = (m[1] ?? '').toLowerCase();
    return {
      ok: true,
      value: [
        makeClause(
          RETURNS_ID,
          'chosenPlayerReturns',
          {
            nonland: flag(RETURNS_ID, what === 'nonland permanent', span),
            creature: flag(RETURNS_ID, what === 'creature', span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const CHOOSE_A_PLAYER_EFFECT_RULES = [
  EFFECT_YOU_MAY_CHOOSE_A_PLAYER,
  EFFECT_CHOSEN_PLAYER_RETURNS,
].map(quietly);
