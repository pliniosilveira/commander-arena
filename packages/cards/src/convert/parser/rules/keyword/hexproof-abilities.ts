/**
 * "Hexproof from activated and triggered abilities" (Volatile Stormdrake; CR 702.11d, 702.11e, 113.7): a hexproof that stops only the abilities of opponents. Read in `keyword.line`.
 */
import { map, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { node } from '../registry';

export function hexproofFromAbilitiesKeyword(rule: string) {
  return node<string, IrKeyword>(
    rule,
    map(
      pattern(/hexproof from activated and triggered abilities(?![\p{L}\p{N}])/iu),
      (m) => m[0],
    ),
    () => ({ kind: 'keyword', name: 'hexproofFromAbilities', params: [] }),
  );
}
