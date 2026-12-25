/**
 * Sentences of group E of the Counter Blitz deck that are one instruction, kept together by `segment.ts`: the four sentences of the search of Scholar of New Horizons (read by
 * `effect.search-reveal-may-put-else-hand`).
 */
const SEARCH_AND_REVEAL = /^search your library for an? [^.,]+ and reveal it\.$/i;
const IF_OPPONENT_MAY_PUT =
  /^if an opponent [^.,]+, you may put that card onto the battlefield(?: tapped)?\.$/i;
const IF_NOT_PUT_HAND =
  /^if you don['’]t put the card onto the battlefield, put it into your hand\.$/i;
const THEN_SHUFFLE = /^then shuffle\.$/i;

export const COUNTER_BLITZ_E_SEARCH_JOIN: readonly [RegExp, RegExp, RegExp, RegExp] = [
  SEARCH_AND_REVEAL,
  IF_OPPONENT_MAY_PUT,
  IF_NOT_PUT_HAND,
  THEN_SHUFFLE,
];

/**
 * Archdruid's Charm: the four sentences of a search that puts its card onto the battlefield when it is of a card type, or else into the hand (read by
 * `effect.search-reveal-put-if-type-else-hand`).
 */
export const SEARCH_PUT_IF_TYPE_OTHERWISE_HAND_JOIN: readonly [RegExp, RegExp, RegExp, RegExp] = [
  SEARCH_AND_REVEAL,
  /^put it onto the battlefield(?: tapped)? if it['’]s an? [a-z]+ card\.$/i,
  /^otherwise, put it into your hand\.$/i,
  THEN_SHUFFLE,
];

/**
 * Stoic Farmer: the four sentences of a search that puts its card onto the battlefield or else into the hand with no choice (read by `effect.search-reveal-put-else-hand`).
 */
export const SEARCH_PUT_OTHERWISE_HAND_JOIN: readonly [RegExp, RegExp, RegExp, RegExp] = [
  SEARCH_AND_REVEAL,
  /^if an opponent [^.,]+, put it onto the battlefield(?: tapped)?\.$/i,
  /^otherwise, put it into your hand\.$/i,
  THEN_SHUFFLE,
];

/**
 * Nazahn: the four sentences of a search that puts its card onto the battlefield when it has the name, or else into the hand (read by `effect.search-reveal-put-if-named-else-hand`).
 */
export const SEARCH_PUT_IF_NAMED_OTHERWISE_HAND_JOIN: readonly [RegExp, RegExp, RegExp, RegExp] = [
  SEARCH_AND_REVEAL,
  /^if you reveal a card named [^.,]+ this way, put it onto the battlefield(?: tapped)?\.$/i,
  /^otherwise, put (?:that card|it) into your hand\.$/i,
  THEN_SHUFFLE,
];
