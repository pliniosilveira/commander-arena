/**
 * The sentences of the villainous choice and Cyberman cards that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them (CR 701.55a,
 * 708.2).
 */

/** Two sentences that are one instruction. */
export const VILLAINOUS_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  // Midnight Crusader Shuttle: the second sentence belongs to the option of the choice.
  [
    /faces a villainous choice — [^.]*until end of turn\.$/i,
    /^if you gain control of a creature this way, tap it, and it['’]s attacking that player\.$/i,
  ],
  [
    /^choose up to \w+ target creatures you don['’]t control\.$/i,
    /^for each of them, that creature['’]s controller faces a villainous choice — /i,
  ],
  [
    /choose an opponent with the most life among your opponents\.$/i,
    /^that player faces a villainous choice — /i,
  ],
  [
    /face down(?: under your control)?(?: and tapped)?\.$/i,
    /^(?:it['’]s a|they['’]re) 2\/2 cyberman artifact creatures?\.$/i,
  ],
];
