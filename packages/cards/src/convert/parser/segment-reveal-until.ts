/**
 * Sentences of a reveal of another player's library that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Curse of Unbinding (CR 701.20a, 404.1): "That player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your
 *   control. That player puts the rest of the revealed cards into their graveyard." (`effect.that-player-reveals-until-you-put-rest-graveyard`): the second sentence puts the card the
 *   first revealed, the third says where the other cards go.
 * - Mirror-Mad Phantasm (CR 701.24, 701.20, 400.7): "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~
 *   is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard." (`effect.self-owner-shuffles-reveals-until-named`).
 */

/** Three sentences that are one instruction. */
export const REVEAL_UNTIL_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^that player reveals cards from the top of their library until they reveal an? [^.]+ card\.$/i,
    /^put that card onto the battlefield under your control\.$/i,
    /^that player puts the rest of the revealed cards into their graveyard\.$/i,
  ],
  [
    /^~['’]s owner shuffles it into their library\.$/i,
    /^if that player does, they reveal cards from the top of that library until a card named ~ is revealed\.$/i,
    /^the player puts that card onto the battlefield and all other cards revealed this way into their graveyard\.$/i,
  ],
];
