/** "a permanent card" as a filter: a leaf module, so the text modules that word it import it without a cycle. */
import type { CardType, ObjectFilter } from '@commander-arena/engine';

/** The six types a "permanent card" is (CR 110.4): `anyOf` of exactly these says "permanent". */
const PERMANENT_TYPES: readonly CardType[] = [
  'artifact',
  'creature',
  'enchantment',
  'land',
  'planeswalker',
  'battle',
];

/** True when the filter is the union of the six permanent types and nothing else. */
export function isPermanentCard(filter: ObjectFilter): boolean {
  const members = filter.anyOf;
  if (members === undefined || Object.keys(filter).length !== 1) return false;
  const types = members.flatMap((m) => (Object.keys(m).length === 1 ? (m.types ?? []) : []));
  return types.length === members.length && PERMANENT_TYPES.every((t) => types.includes(t));
}
