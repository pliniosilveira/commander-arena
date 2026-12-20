/**
 * The three sentences of Springheart Nantuko's landfall ability that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them
 * (`effect.may-pay-if-attached-copy-else-token`, CR 118.3, 608.2c): "you may pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that's a copy of
 * that creature. If you didn't create a token this way, create a 1/1 green Insect creature token." The second sentence is what the payment buys, the third what happens without it.
 */
export const PAY_IF_ATTACHED_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  [
    /(?:^|, )you may pay (?:\{[^}]+\})+ if ~ is attached to a creature you control\.$/i,
    /^if you do, create a token that['’]s a copy of that creature\.$/i,
    /^if you didn['’]t create a token this way, create [^.]+ tokens?\.$/i,
  ],
];
