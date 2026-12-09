/**
 * Segment joins of the Avengers Assemble deck, group "statics" (issue 82, Heroic Sacrifice; CR 614.9, 603.7): the three sentences are one instruction, and the whole text is a spell whose
 * "instead" belongs to the redirection the spell makes, not to a replacement effect of a permanent.
 */
export const CHOOSE_TARGET_REDIRECT_DIES_TRIPLE_JOINS: readonly (readonly [
  RegExp,
  RegExp,
  RegExp,
])[] = [
  [
    /^choose target creature you control\.$/i,
    /^until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead(?: \(if it['’]s still on the battlefield\))?\.$/i,
    /^when that creature dies this turn, put its counters on up to one target creature you control and draw a card\.$/i,
  ],
];

/** The whole text of Heroic Sacrifice. */
export const CHOOSE_TARGET_REDIRECT_DIES_SPELL =
  /^choose target creature you control\. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead(?: \(if it['’]s still on the battlefield\))?\. when that creature dies this turn, put its counters on up to one target creature you control and draw a card\.$/i;
