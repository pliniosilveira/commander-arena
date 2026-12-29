/**
 * "Hexproof from activated and triggered abilities" (Volatile Stormdrake; CR 702.11d, 702.11e, 113.7): a hexproof that stops only the abilities of opponents. Read in `keyword.line`
 * like the other keywords without a number.
 *
 * "Hexproof from black", "hexproof from monocolored", "hexproof from multicolored" (Knight of Malice, General Ferrous Rokiric, Sphinx of the Guildpact; CR 702.11d, 105.2a, 105.2b): hexproof
 * from a quality of the source. Colors read as a protection from colors does ("hexproof from blue and from black", CR 702.11f); any other quality ("hexproof from artifacts") is not read.
 */
import { choice, map, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { node } from '../registry';
import { COLOR_QUALITIES } from './protection';

export function hexproofFromAbilitiesKeyword(rule: string) {
  return node<string, IrKeyword>(
    rule,
    map(pattern(/hexproof from activated and triggered abilities(?![\p{L}\p{N}])/iu), (m) => m[0]),
    () => ({ kind: 'keyword', name: 'hexproofFromAbilities', params: [] }),
  );
}

export function hexproofFromQualityKeyword(rule: string) {
  return choice(
    node<RegExpExecArray, IrKeyword>(
      rule,
      pattern(/hexproof from monocolored(?![\p{L}\p{N}])/iu),
      () => ({ kind: 'keyword', name: 'hexproofFromMonocolored', params: [] }),
    ),
    node<RegExpExecArray, IrKeyword>(
      rule,
      pattern(/hexproof from multicolored(?![\p{L}\p{N}])/iu),
      () => ({ kind: 'keyword', name: 'hexproofFromMulticolored', params: [] }),
    ),
    node<string[], IrKeyword>(
      rule,
      (ctx, pos) => {
        const head = pattern(/hexproof from /iu)(ctx, pos);
        return head.ok ? COLOR_QUALITIES(ctx, head.pos) : head;
      },
      (colors) => ({ kind: 'keyword', name: 'hexproofFromColors', params: [], colors }),
    ),
  );
}
