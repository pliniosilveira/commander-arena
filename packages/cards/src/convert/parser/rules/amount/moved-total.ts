/**
 * The value phrase of Undead Unleashed deck group 8: "the total power of the cards exiled this way" (Stitcher Geralf: "Create an X/X blue Zombie creature token, where X is the total power
 * of the cards exiled this way"). An atom of the value family (`value.ts`), read after "where X is ".
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';

/**
 * "the total power of the cards exiled this way" (CR 208.1, 202.3, 608.2c: the stat of the cards the exile before it moved, added; nothing exiled is 0). Also "the total toughness" and
 * "the total mana value". The engine's `movedTotal`. Read only where the lowering finds an exile of the same text before it. Not read: another verb ("milled this way", "discarded this
 * way"), "the greatest power", "creatures" for "cards", a card type ("the creature cards"), a number of cards, "those cards".
 */
export const MOVED_TOTAL_AMOUNT = (ctx: Parameters<ReturnType<typeof pattern>>[0], pos: number) => {
  const r = pattern(
    /the total (power|toughness|mana value) of the cards exiled this way(?![\p{L}\p{N}'’])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  const word = (r.value[1] ?? '').toLowerCase();
  const stat = word === 'power' ? 'power' : word === 'toughness' ? 'toughness' : 'manaValue';
  const value: IrAmount = {
    kind: 'movedTotal',
    stat,
    span: { start: pos, end: r.pos },
  };
  return { ok: true as const, value, pos: r.pos };
};
