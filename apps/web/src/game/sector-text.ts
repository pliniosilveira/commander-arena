/** The words of a creature's sector (Space sculptor, Space Beleren), for the badge on its card and its accessible name. */
import type { ObjectView } from '@commander-arena/engine';

const SECTORS = { alpha: 'α Alpha', beta: 'β Beta', gamma: 'γ Gamma' } as const;

export function sectorBadge(o: ObjectView): { text: string; words: string } | null {
  return o.sector === undefined
    ? null
    : { text: SECTORS[o.sector], words: `in the ${o.sector} sector` };
}
