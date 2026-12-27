/**
 * The two sentences of Final Fortune that `segment.ts` keeps together, one instruction read by one rule (`effect.extra-turn-lose-at-its-end`): "Take an extra turn after this one." creates the
 * turn and "At the beginning of that turn's end step, you lose the game." is about that turn (CR 603.7, 500.7).
 */
export const EXTRA_TURN_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /(?:^|: )take an extra turn after this one\.$/i,
    /^at the beginning of that turn['’]s end step, you lose the game\.$/i,
  ],
];
