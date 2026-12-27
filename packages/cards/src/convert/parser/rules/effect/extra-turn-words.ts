/** The words of a number of extra turns (CR 500.7), shared by `effect.take-extra-turn` and the "takes" action of `effect.player`. */
import { choice, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { family } from '../registry';

const END = '(?![\\p{L}\\p{N}])';

/** After the verb: "an extra turn after this one" (no number) or "[number or X] extra turns after this one". */
export const EXTRA_TURNS: Parser<IrAmount | null> = choice(
  map(pattern(new RegExp(`an extra turn after this one${END}`, 'iu')), () => null),
  map(
    sequence(
      family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
      pattern(new RegExp(` extra turns after this one${END}`, 'iu')),
    ),
    ([count]): IrAmount | null => count,
  ),
);
