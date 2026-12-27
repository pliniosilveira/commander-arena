/**
 * Sentences of an Aura that flickers what it enchants, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Teferi's Time Twist (CR 603.7c, 614.1c): "Exile target ... Return that card to the battlefield under its owner's control at the beginning of the next end step. If it enters as a
 *   creature, it enters with an additional +1/+1 counter on it." (`effect.flicker-end-step-creature-counter`).
 * - Flickerform (CR 603.7c, 303.4f): "Exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card to the battlefield under its
 *   owner's control. If you do, return the other cards exiled this way to the battlefield under their owners' control attached to that creature." (`effect.flicker-with-auras`).
 */

/** Three sentences that are one instruction. */
export const FLICKER_WITH_AURAS_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, |: )exile enchanted creature and all auras attached to it\.$/i,
    /^at the beginning of the next end step, return that card to the battlefield under its owner['’]s control\.$/i,
    /^if you do, return the other cards exiled this way to the battlefield under their owners['’] control attached to that creature\.$/i,
  ],
  [
    /(?:^|, |: )exile target [^.]+\.$/i,
    /^return that card to the battlefield under its owner['’]s control at the beginning of the next end step\.$/i,
    /^if it enters as a creature, it enters with an additional \+1\/\+1 counter on it\.$/i,
  ],
];
