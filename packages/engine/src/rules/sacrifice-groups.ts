/**
 * A cost that sacrifices several different permanents, each described by its own filter ("Sacrifice a Swamp and a Forest", CR 701.21a, 118.3, 602.2b). Each part needs a permanent
 * of its own: one that matches several parts pays only one of them (a land that is both a Swamp and a Forest is one land), so the cost can be paid when the parts can be given
 * different permanents, and an answer is legal when the permanents chosen can be matched to the parts that way. The matching is polynomial and the listing of the sets prunes the parts that cannot be paid.
 */
import type { ObjectId } from '../ids';

/** The most assignments listed for one decision. */
const MAX_ASSIGNMENTS = 200;

/**
 * Whether each group can be given a different permanent of its own list: a bipartite matching, found by augmenting paths (so a cost of many parts that name the same
 * permanents, "Sacrifice ~ and thirteen Blood tokens", is not a search over their orders).
 */
export function canAssignDistinct(groups: readonly (readonly ObjectId[])[]): boolean {
  const owner = new Map<ObjectId, number>();
  const place = (i: number, seen: Set<ObjectId>): boolean => {
    for (const id of groups[i] ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const holder = owner.get(id);
      if (holder === undefined || place(holder, seen)) {
        owner.set(id, i);
        return true;
      }
    }
    return false;
  };
  return groups.every((_, i) => place(i, new Set()));
}

/**
 * Every set of permanents that gives each group a different permanent of its own list, each set listed once (in the order of the first group's candidates), up to a limit. A part
 * that has the same list as the part before it takes a permanent that comes later in that list (the parts of "thirteen Blood tokens" are interchangeable, so only the set matters), and
 * a branch that can no longer give every part a permanent is left at once.
 */
export function distinctAssignments(
  groups: readonly (readonly ObjectId[])[],
): readonly (readonly ObjectId[])[] {
  const seen = new Set<string>();
  const out: ObjectId[][] = [];
  const chosen: ObjectId[] = [];
  const sameList = (a: readonly ObjectId[], b: readonly ObjectId[]): boolean =>
    a.length === b.length && a.every((id, k) => id === b[k]);
  const walk = (i: number): void => {
    if (out.length >= MAX_ASSIGNMENTS) return;
    const group = groups[i];
    if (group === undefined) {
      const key = [...chosen].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        out.push([...chosen]);
      }
      return;
    }
    const previous = groups[i - 1];
    const twin = previous !== undefined && sameList(previous, group);
    const before = chosen[i - 1];
    const after = twin && before !== undefined ? group.indexOf(before) + 1 : 0;
    for (let k = after; k < group.length; k += 1) {
      const id = group[k];
      if (id === undefined || chosen.includes(id)) continue;
      chosen.push(id);
      if (canAssignDistinct(groups.slice(i + 1).map((g) => g.filter((x) => !chosen.includes(x))))) {
        walk(i + 1);
      }
      chosen.pop();
    }
  };
  walk(0);
  return out;
}

/** Whether `chosen` is one permanent for each group, matched so that each is in the list of the group it pays. */
export function matchesGroups(
  chosen: readonly ObjectId[],
  groups: readonly (readonly ObjectId[])[],
): boolean {
  if (chosen.length !== groups.length || new Set(chosen).size !== chosen.length) return false;
  return canAssignDistinct(groups.map((group) => group.filter((id) => chosen.includes(id))));
}
