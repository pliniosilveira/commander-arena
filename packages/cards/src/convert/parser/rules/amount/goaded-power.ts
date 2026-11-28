/**
 * The value phrase of the Blame Game deck: "the total power of creatures goaded this way" (Havoc Eater: "Put X +1/+1 counters on this creature, where X is the total power of creatures
 * goaded this way"). An atom of the value family (`value.ts`), read after "where X is ".
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';

/**
 * "the total power of creatures goaded this way" (CR 701.15a, 608.2c: the power, as each was goaded, of the creatures the goad instructions before it in the same text goaded; a creature
 * the controller had goaded already is not goaded again, CR 701.15d, so it is not counted). The engine's `thisWay` `goadedPower`. Read only where the lowering finds a `goad` of the same
 * text before it. Not read: another verb ("exiled this way"), another stat ("the total toughness"), "the greatest power", a type ("of Dragons"), "you control".
 */
export const GOADED_POWER_AMOUNT = (
  ctx: Parameters<ReturnType<typeof pattern>>[0],
  pos: number,
) => {
  const r = pattern(/the total power of creatures goaded this way(?![\p{L}\p{N}'’])/iu)(ctx, pos);
  if (!r.ok) return r;
  const value: IrAmount = {
    kind: 'thisWay',
    what: 'goadedPower',
    words: [],
    span: { start: pos, end: r.pos },
  };
  return { ok: true as const, value, pos: r.pos };
};
