import type { ObjectId } from '../ids';

type Limit = { readonly limit: number; readonly values: Readonly<Record<ObjectId, number>> };

/** Most subsets `withinTotalManaValueSets` tries before it stops looking (a graveyard may hold dozens of cards). */
const MAX_TRIED = 50_000;

/**
 * The answers worth listing for "any number of cards with total mana value N or less" (`ChooseSelector.totalManaValueAtMost`, CR 202.3, 608.2d; any legal answer is accepted all the same):
 * nothing, the maximal sets within the limit (cards taken in the order of `legal`, a set stopping when nothing more fits; at most `limit` answers) and each card alone.
 */
export function withinTotalManaValueSets(
  legal: readonly ObjectId[],
  need: Limit,
  limit: number,
): ObjectId[][] {
  const out: ObjectId[][] = [[]];
  const known = new Set<string>();
  const add = (set: ObjectId[]): void => {
    const key = [...set].sort().join(',');
    if (set.length === 0 || known.has(key) || out.length >= limit - 1) return;
    known.add(key);
    out.push(set);
  };
  const mv = (id: ObjectId): number => need.values[id] ?? 0;
  const chosen: ObjectId[] = [];
  let tried = 0;
  const walk = (start: number, total: number): void => {
    let extended = false;
    for (let i = start; i < legal.length; i += 1) {
      if (out.length >= limit - 1 || tried >= MAX_TRIED) return;
      const id = legal[i];
      if (id === undefined || total + mv(id) > need.limit) continue;
      tried += 1;
      extended = true;
      chosen.push(id);
      walk(i + 1, total + mv(id));
      chosen.pop();
    }
    // A set no card of the rest can join is maximal among those that start the same way.
    if (!extended && chosen.length > 0) add([...chosen]);
  };
  walk(0, 0);
  for (const id of legal) if (mv(id) <= need.limit) add([id]);
  return out;
}
