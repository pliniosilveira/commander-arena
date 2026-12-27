/**
 * Sentences of Bathe in Light and Tariel, Reckoner of Souls that are one instruction, kept together by `segment.ts` (each pair is the first sentence and the one that says what is done
 * with what it chose).
 */

/** "Choose a color. Target creature and each other creature ... gain protection from the chosen color until end of turn." (CR 608.2d): read by `effect.choose-color-gain-protection`. */
const CHOOSE_A_COLOR = /(?:^|[:—] ?)choose a color\.$/i;
const GAIN_PROTECTION_FROM_CHOSEN =
  /^.* gain protection from the chosen color until end of turn\.$/i;

/** "Choose a creature card at random from target opponent's graveyard. Put that card onto the battlefield under your control." (CR 608.2c): read by `effect.put-random-card-of-target-opponent`. */
const CHOOSE_AT_RANDOM_FROM_OPPONENT =
  /(?:^|: )choose a creature card at random from target opponent['’]s graveyard\.$/i;
const PUT_THAT_CARD_UNDER_YOUR_CONTROL =
  /^put that card onto the battlefield under your control\.$/i;

/** The Great Work (CR 601.2, 614.1a): the permission and the exile rider are one instruction (`effect.cast-from-any-graveyard-and-exile`). */
const MAY_CAST_FROM_ANY_GRAVEYARD =
  /(?:^|[:—] ?)until end of turn, you may cast instant and sorcery spells from any graveyard\.$/i;
const CAST_THIS_WAY_EXILE =
  /^if a spell cast this way would be put into a graveyard, exile it instead\.$/i;

/** Season of Gathering (CR 608.2d): the choice of a type and what is done to that type are one instruction (`effect.destroy-all-of-chosen-kind`). */
const CHOOSE_ARTIFACT_OR_ENCHANTMENT = /(?:^|— ?)choose artifact or enchantment\.$/i;
const DESTROY_ALL_OF_CHOSEN = /^destroy all permanents of the chosen type\.$/i;

export const RADIANCE_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [CHOOSE_ARTIFACT_OR_ENCHANTMENT, DESTROY_ALL_OF_CHOSEN],
  [MAY_CAST_FROM_ANY_GRAVEYARD, CAST_THIS_WAY_EXILE],
  [CHOOSE_A_COLOR, GAIN_PROTECTION_FROM_CHOSEN],
  [CHOOSE_AT_RANDOM_FROM_OPPONENT, PUT_THAT_CARD_UNDER_YOUR_CONTROL],
];
