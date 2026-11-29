/**
 * What a suspected permanent has (CR 701.60c): menace and "This creature can't block". Kept apart from `rules/suspect.ts` (the action) so `rules/derive.ts` can import them.
 */
import type { Ability } from '../ast/types';

/** CR 701.60c: the menace of a suspected permanent. */
export const SUSPECT_MENACE: Ability = { kind: 'keyword', keyword: { kind: 'menace' } };

/**
 * CR 701.60c: "This creature can't block", the static ability a suspected permanent has. A marker the layers give and take away like any ability; `rules/derive.ts` reads the
 * restriction from it (by identity), so a permanent that loses all abilities no longer has it.
 */
export const SUSPECT_CANT_BLOCK: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'cantBlock' },
};
