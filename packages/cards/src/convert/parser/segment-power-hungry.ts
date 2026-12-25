/**
 * Sentences of the Power Hungry precon (issue 241) that `segment.ts` keeps together, each pair one instruction read by one rule:
 *
 * - Reincarnation: "Choose target creature." names the creature and the delayed triggered ability is about it (`effect.choose-target-dies-return-from-owner`).
 * - Capricious Efreet: "choose target ... and up to two target ..." names the targets and "Destroy one of them at random." is about them (`effect.choose-targets-destroy-at-random`).
 */
export const POWER_HUNGRY_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|: )choose target creature\.$/i,
    /^when that creature dies this turn, return a creature card from its owner['’]s graveyard to the battlefield under the control of that creature['’]s owner\.$/i,
  ],
  [
    /(?:^|, )choose target nonland permanent you control and up to two target nonland permanents you don['’]t control\.$/i,
    /^destroy one of them at random\.$/i,
  ],
];
