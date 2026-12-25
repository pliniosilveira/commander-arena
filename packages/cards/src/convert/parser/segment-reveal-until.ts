/**
 * Sentences of a reveal of another player's library that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Curse of Unbinding (CR 701.20a, 404.1): "That player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your
 *   control. That player puts the rest of the revealed cards into their graveyard." (`effect.that-player-reveals-until-you-put-rest-graveyard`): the second sentence puts the card the
 *   first revealed, the third says where the other cards go.
 * - Mirror-Mad Phantasm (CR 701.24, 701.20, 400.7): "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~
 *   is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard." (`effect.self-owner-shuffles-reveals-until-named`).
 * - Nascent Metamorph (CR 701.20a, 707.2, 401.4): "Target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of
 *   turn. Then that player puts all cards revealed this way on the bottom of their library in a random order." (`effect.target-opponent-reveals-until-becomes-copy`): the second sentence
 *   copies the card the first revealed, the third puts every card revealed on the bottom.
 */

/** Three sentences that are one instruction. */
export const REVEAL_UNTIL_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  // Oath of Druids (CR 115.1, 701.20a): the second and third sentences are about the player the first names (`effect.opponent-ahead-on-creatures-reveals`).
  [
    /(?:^|, )that player chooses target player who controls more creatures than they do and is their opponent\.$/i,
    /^the first player may reveal cards from the top of their library until they reveal a creature card\.$/i,
    /^if the first player does, that player puts that card onto the battlefield and all other cards revealed this way into their graveyard\.$/i,
  ],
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
  [
    /^target opponent reveals cards from the top of their library until they reveal an? [^.]+ card\.$/i,
    /^~ becomes a copy of that card until end of turn\.$/i,
    /^then that player puts all cards revealed this way on the bottom of their library in a random order\.$/i,
  ],
];

/**
 * Collision of Realms (CR 701.24, 701.20a, 608.2c): "Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this
 * way reveals cards ... until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order." The second sentence
 * is about what the first shuffled, so the two are one instruction (`effect.each-player-shuffles-owned-reveals-until`).
 */
export const REVEAL_UNTIL_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  // Divergent Transformations (CR 701.13, 701.20a): "For each of those creatures" is about the creatures the first sentence exiles (`effect.exile-targets-controllers-reveal-until`).
  [
    /^exile two target creatures\.$/i,
    /^for each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library\.$/i,
  ],
  [
    /(?:^|, )each player shuffles all [a-z]+s they own into their library\.$/i,
    /^each player who shuffled an? nontoken [a-z]+ into their library this way reveals cards from the top of their library until they reveal an? [a-z]+ card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order\.$/i,
  ],
];
