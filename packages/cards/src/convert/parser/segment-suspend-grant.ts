/**
 * The sentences of the cards that exile a card with time counters and give it suspend (Doom Prevails deck), kept together by the segmenter (`segment.ts`) so that one rule reads them: "that
 * card" and "it" of the later sentences are the card the first exiled (CR 608.2c, 400.7).
 *
 * - Kang Prime (CR 701.13, 122.1, 702.62a): "..., exile cards from the top of your library until you exile a nonland card. Put two time counters on that card. If it doesn't have suspend, it
 *   gains suspend." (`effect.exile-top-until-time-counters-suspend`)
 * - Doom's Time Platform (CR 122.1, 702.62a): "..., exile target nonland card from your graveyard with two time counters on it. If it doesn't have suspend, it gains suspend."
 *   (`effect.exile-with-time-counters-suspend`)
 */

const IF_NO_SUSPEND_GAINS = /^if it doesn['’]t have suspend, it gains suspend\.$/i;

/** Three sentences that are one instruction. */
export const SUSPEND_GRANT_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )exile cards from the top of your library until you exile an? [^.,]+ card\.$/i,
    /^put (?:a|an|one|two|three|four|five|\d+) time counters? on (?:that card|it)\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // The Parting of the Ways (CR 202.3, 702.62a).
  [
    /(?:^|, |— )exile the top (?:two|three|four|five|\d+) cards of your library\.$/i,
    /^for each nonland card exiled this way, put a number of time counters on that card equal to its mana value\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // Ecstatic Beauty (CR 702.62a).
  [
    /(?:^|, )exile the top (?:two|three|four|\d+) cards of your library\.$/i,
    /^you may play those cards until end of turn\.$/i,
    /^put (?:two|three|four|five|\d+) time counters on each of those cards that has suspend\.$/i,
  ],
  // The Wedding of River Song (CR 121.1, 608.2c).
  [
    /(?:^|, )draw (?:two|three|four|\d+) cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value\.$/i,
    /^then target opponent does the same\.$/i,
    /^cards exiled this way that don['’]t have suspend gain suspend\.$/i,
  ],
  // Sinister Concierge (CR 122.1, 702.62a, 608.2c): "..., you may exile it and put three time counters on it. If you do, exile up to one target creature and put three time counters on it.
  // Each card exiled this way that doesn't have suspend gains suspend." (`effect.may-exile-it-and-target-time-counters-suspend`)
  [
    /(?:^|, )(?:you may )?exile it and put (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    /^if you do, exile up to one target [^.,]+ and put (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    /^each card exiled this way that doesn['’]t have suspend gains suspend\.$/i,
  ],
];

/** Four sentences that are one instruction. */
export const SUSPEND_GRANT_QUAD_JOINS: readonly (readonly [RegExp, RegExp, RegExp, RegExp])[] = [
  // Sibylline Soothsayer (CR 701.20, 702.62a, 401.4).
  [
    /(?:^|, )reveal cards from the top of your library until you reveal a nonland card with mana value \d+ or greater\.$/i,
    /^exile that card with (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    IF_NO_SUSPEND_GAINS,
    /^put the rest of the revealed cards on the bottom of your library in a random order\.$/i,
  ],
];

/** Two sentences that are one instruction. */
export const SUSPEND_GRANT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|, )exile target [^.,]+ card from your graveyard with (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // The Caves of Androzani (CR 122.1, 608.2d): a counter chosen on each permanent and the additional one of that kind (`effect.additional-counter-on-each`).
  [
    /(?:^|, )for each [^.,]+, choose a counter on it\.$/i,
    /^you may put an additional counter of that kind on that (?:permanent|creature)\.$/i,
  ],
  // Clockspinning (CR 122.1, 702.62b).
  [
    /(?:^|, )choose a counter on target permanent or suspended card\.$/i,
    /^remove that counter from that permanent or card or put another of those counters on it\.$/i,
  ],
  // The Face of Boe (CR 118.9, 702.62a).
  [
    /(?:^|: )(?:you may )?cast a spell with suspend from your hand\.$/i,
    /^if you do, pay its suspend cost rather than its mana cost\.$/i,
  ],
  // Rory Williams (CR 122.1, 702.62a).
  [
    /(?:^|, )exile it with (?:a|an|one|two|three|four|five|\d+) time counters? on it\.$/i,
    /^it gains suspend\.$/i,
  ],
  // The Eleventh Doctor (CR 702.62a).
  [
    /(?:^|, )(?:you may )?exile a card from your hand with a number of time counters on it equal to its mana value\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
  // Jhoira of the Ghitu (CR 122.1, 702.62a, 400.7): "...: Put four time counters on the exiled card. If it doesn't have suspend, it gains suspend." (`effect.put-time-counters-exiled-card-suspend`)
  [
    /(?:^|: )put (?:a|an|one|two|three|four|five|\d+) time counters? on the exiled card\.$/i,
    IF_NO_SUSPEND_GAINS,
  ],
];
