/**
 * The two sentences of an instruction that untaps the basic lands a search put onto the battlefield and makes them creatures that are still lands (Hunting Wilds; CR 701.26a, 608.2c,
 * 613.1d): "If ~ was kicked, untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands." The second sentence is said of the lands
 * of the first and sits under its condition, so the segmenter keeps them together for one rule (`effect.untap-searched-become-creatures`).
 */
export const UNTAP_ANIMATE_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:if [^,.]+, )?untap all [a-z]+ put onto the battlefield this way\.$/i,
    /^they become \d+\/\d+ [a-z]+ creatures with [a-z ,]+ that are still lands\.$/i,
  ],
];
