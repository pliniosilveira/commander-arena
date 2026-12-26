/**
 * The power and toughness a copy of a creature would have (issue 1299). A copy takes the copiable values and not the counters
 * (CR 707.2): a 0/0 with eight +1/+1 counters is an 8/8 on the battlefield and a 0/0 as a copy, which dies as it enters
 * (CR 704.5f). The view shows the size with the counters, so they are taken off here. Auras, Equipment and effects that change
 * the size are not copied either, but the view does not say how much of the size is theirs: they still count.
 */
import type { ObjectView } from '@commander-arena/engine';
import { powerOf, toughnessOf } from './casual-view';

/** A counter that changes power and toughness, "+1/+1" or "-0/-1" (CR 122.1a). */
const SIZE_COUNTER = /^([+-]\d+)\/([+-]\d+)$/;

/** What the counters on `o` add to its power and toughness. */
export function counterBonus(o: ObjectView): {
  readonly power: number;
  readonly toughness: number;
} {
  let power = 0;
  let toughness = 0;
  for (const [kind, count] of Object.entries(o.counters)) {
    const size = SIZE_COUNTER.exec(kind);
    if (size === null) continue;
    power += Number(size[1]) * count;
    toughness += Number(size[2]) * count;
  }
  return { power, toughness };
}

/** The power and toughness a copy of `o` would have. */
export function copiedBody(o: ObjectView): { readonly power: number; readonly toughness: number } {
  const bonus = counterBonus(o);
  return { power: powerOf(o) - bonus.power, toughness: toughnessOf(o) - bonus.toughness };
}

/** Whether a copy of `o` would be a creature that dies as it enters (CR 704.5f). */
export const copyDies = (o: ObjectView): boolean =>
  o.types.includes('creature') && copiedBody(o).toughness <= 0;
