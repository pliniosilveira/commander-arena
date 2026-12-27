/**
 * The sentences of the Blame Game deck (CR 615.5, 615.8, 609.7, 614.9) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them:
 *
 * - Comeuppance: a prevention of all damage and the two sentences that say what the spell deals back (`effect.prevent-all-reflect-creature`).
 * - Deflecting Palm: the next damage of a source of the player's choice is prevented, and the spell deals that much to the controller of the source (`effect.prevent-next-source-of-choice`);
 *   New Way Forward: the same shield, whose additional effect is a triggered ability that also draws that many cards.
 * - Gideon's Sacrifice: the choice of a permanent and the redirection of damage to it (`effect.choose-redirect-damage`).
 */

/** Two sentences that are one instruction. */
export const PREVENT_REFLECT_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^the next time a source of your choice would deal damage to you this turn, prevent that damage\.$/i,
    /^if damage is prevented this way, ~ deals that much damage to that source['’]s controller\.$/i,
  ],
  // New Way Forward (CR 603.12): the additional effect is a triggered ability, "when damage is prevented this way".
  [
    /^the next time a source of your choice would deal damage to you this turn, prevent that damage\.$/i,
    /^when damage is prevented this way, ~ deals that much damage to that source['’]s controller and you draw that many cards\.$/i,
  ],
  // Reverse Damage (CR 615.5, 119.9): the life gained is the additional effect of the shield (`effect.prevent-next-source-of-choice-plain`).
  [
    /^the next time a source of your choice would deal damage to you this turn, prevent that damage\.$/i,
    /^you gain life equal to the damage prevented this way\.$/i,
  ],
  [
    /^choose a creature or planeswalker you control\.$/i,
    /^all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead(?: \(if it['’]s still on the battlefield\))?\.$/i,
  ],
];

/** Three sentences that are one instruction. */
export const PREVENT_REFLECT_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /^prevent all damage that would be dealt [^.]*\.$/i,
    /^if damage from a creature source is prevented this way, ~ deals that much damage to that creature\.$/i,
    /^if damage from a noncreature source is prevented this way, ~ deals that much damage to the source['’]s controller\.$/i,
  ],
];

/** The whole text of Gideon's Sacrifice: it says "instead", which would read as a replacement effect of a permanent. */
export const CHOOSE_REDIRECT_DAMAGE_SPELL =
  /^choose a creature or planeswalker you control\. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead(?: \(if it['’]s still on the battlefield\))?\.$/i;
