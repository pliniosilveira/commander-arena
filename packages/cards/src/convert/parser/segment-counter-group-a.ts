/**
 * Sentences of the Final Fantasy X counter group (Together Forever) that `segment.ts` keeps together: "Choose target creature with a counter on it." names the creature and "When that creature
 * dies this turn, return that card to its owner's hand." is the delayed triggered ability about it, so the two are one instruction (`effect.choose-target-dies-return`).
 */
export const CHOOSE_TARGET_CREATURE =
  /(?:^|: )choose target creature(?: with a counter on it)?\.$/i;
export const WHEN_THAT_CREATURE_DIES_RETURN =
  /^when that creature dies this turn, return that card to its owner['’]s hand\.$/i;

/** Cryptek: "Choose another target artifact creature you control." and the delayed return of it, tapped, under the controller's control. */
export const CHOOSE_ANOTHER_ARTIFACT_CREATURE =
  /(?:^|: )choose another target artifact creature you control\.$/i;
export const WHEN_THAT_CREATURE_DIES_RETURN_TAPPED =
  /^when that creature dies this turn, return it to the battlefield tapped under your control\.$/i;

/** Canoptek Wraith: "Choose a land you control." names the land and "Then search your library for up to two basic land cards which have the same name as the chosen land, ..." reads it. */
export const CHOOSE_LAND_YOU_CONTROL = /(?:^|: |, )choose a land you control\.$/i;
export const THEN_SEARCH_SAME_NAME_AS_CHOSEN_LAND =
  /^then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle\.$/i;
