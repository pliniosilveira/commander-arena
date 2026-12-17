/**
 * Costs that depend on the targets, looked at before the targets are chosen (CR 601.2c, 601.2f, 601.2h, 602.2b). What a choice of targets costs depends only on which discounts and
 * taxes it brings, so targets that bring the same are alike: they are sorted into groups, and the ways to fill the slots are told apart by how many of each group they take, not by
 * which ones. Used for spells (`rules/target-discount.ts`) and for activated abilities (`rules/activate-targets.ts`).
 */
import type { CostByTargets, TargetChoiceSpec, TargetsDecision } from '../state/decisions';
import type { ChosenTarget } from '../state/types';

/** A slot as the cost sees it: how many targets it takes and the legal ones. */
export interface CostSlot {
  readonly min: number;
  readonly max: number;
  readonly legal: readonly ChosenTarget[];
}

/** What one discount or tax does to the cost: generic mana more or less, and what sets it apart from another of the same amount (the colors it takes off, the cost it is for). */
export interface CostChange {
  readonly more: number;
  readonly less: number;
  readonly tag?: string;
}

/** One discount or tax that reads the targets: what it does when `target` is one of them, or null when that target does not bring it. It applies once, however many targets do. */
export interface TargetAdjuster {
  readonly read: (target: ChosenTarget) => CostChange | null;
  /** "If it targets two creatures you control": how many targets have to bring it (default 1). */
  readonly needs?: number;
}

const keyOf = (t: ChosenTarget): string => (t.kind === 'object' ? t.id : `seat ${t.seat}`);

/** The discounts and taxes a choice of targets brings, added up, as text: two choices with the same text cost the same. */
export function costOfTargets(
  changes: readonly CostByTargets[],
  chosen: readonly ChosenTarget[],
): string {
  const keys = new Set(chosen.map(keyOf));
  let more = 0;
  let less = 0;
  const tags: string[] = [];
  for (const c of changes) {
    const here = c.targets.filter((t) => keys.has(keyOf(t))).length;
    if (here < c.needs) continue;
    more += c.more;
    less += c.less;
    if (c.tag !== undefined) tags.push(c.tag);
  }
  return `+${more} -${less} ${tags.sort().join()}`.trim();
}

/** The adjusters with the legal targets that bring each; one that does not change the cost by the same for every target has an entry for each change. */
function changesOf(
  slots: readonly CostSlot[],
  adjusters: readonly TargetAdjuster[],
): readonly CostByTargets[] {
  const targets = new Map(slots.flatMap((s) => s.legal.map((t) => [keyOf(t), t] as const)));
  return adjusters.flatMap(({ read, needs = 1 }) => {
    const entries = new Map<string, CostByTargets & { targets: ChosenTarget[] }>();
    for (const t of targets.values()) {
      const change = read(t);
      if (change === null) continue;
      const key = `${change.more} ${change.less} ${change.tag ?? ''}`;
      const entry = entries.get(key);
      if (entry === undefined) entries.set(key, { ...change, needs, targets: [t] });
      else entry.targets.push(t);
    }
    return [...entries.values()];
  });
}

/** Targets that are alike for the cost, and legal for the same slots. `counted`: each one of them taken changes the cost again (a tax of its own), so how many are taken matters. */
interface Group {
  readonly name: string;
  readonly counted: boolean;
  readonly members: ChosenTarget[];
}

function groupsOf(
  slots: readonly CostSlot[],
  changes: readonly CostByTargets[],
): ReadonlyMap<string, Group> {
  const groups = new Map<string, Group>();
  const slotKeys = slots.map((s) => new Set(s.legal.map(keyOf)));
  const changeKeys = changes.map((c) => new Set(c.targets.map(keyOf)));
  const byTarget = new Map<string, Group>();
  for (const t of slots.flatMap((s) => s.legal)) {
    const key = keyOf(t);
    if (byTarget.has(key)) continue;
    let counted = false;
    const brings = changes.flatMap((c, i) => {
      if (changeKeys[i]?.has(key) !== true) return [];
      // A change only this target brings is like the same change only another target brings.
      const own = c.targets.length === 1 && c.needs === 1;
      if (own || c.needs > 1) counted = true;
      return [own ? `own ${c.more} ${c.less} ${c.tag ?? ''}` : `${i}`];
    });
    const legalFor = slotKeys.map((s) => (s.has(key) ? '1' : '0')).join('');
    const name = `${brings.sort().join(';')}|${legalFor}`;
    const group = groups.get(name) ?? { name, counted, members: [] };
    group.members.push(t);
    groups.set(name, group);
    byTarget.set(key, group);
  }
  return byTarget;
}

/** One way to fill the slots: the targets taken (some of the members of each group, standing for any of them) and the groups each slot takes from. */
interface Way {
  readonly taken: readonly ChosenTarget[];
  readonly groups: readonly (readonly string[])[];
}

/** More ways than this are not told apart: it takes five or more permanents that each read the targets by a filter of their own, and a spell with several targets. */
const MAX_WAYS = 20_000;

/** Every way to fill one slot after `taken` went to the slots before it; a target may be taken for two slots (CR 601.2c), and then brings its changes once. */
function fillSlot(
  slot: CostSlot,
  groups: readonly Group[],
  taken: readonly ChosenTarget[],
): { readonly taken: readonly ChosenTarget[]; readonly groups: readonly string[] }[] {
  const used = new Set(taken.map(keyOf));
  let ways: { taken: ChosenTarget[]; groups: string[]; least: number; most: number }[] = [
    { taken: [], groups: [], least: 0, most: 0 },
  ];
  for (const { name, counted, members } of groups) {
    const old = members.filter((t) => used.has(keyOf(t)));
    const fresh = members.filter((t) => !used.has(keyOf(t)));
    const options: { taken: ChosenTarget[]; least: number; most: number }[] = [];
    if (counted) {
      for (let a = 0; a <= old.length; a += 1) {
        for (let b = 0; b <= fresh.length; b += 1) {
          if (a + b > 0 && a + b <= slot.max) {
            options.push({
              taken: [...old.slice(0, a), ...fresh.slice(0, b)],
              least: a + b,
              most: a + b,
            });
          }
        }
      }
    } else {
      options.push({ taken: members.slice(0, 1), least: 1, most: members.length });
    }
    ways = ways.flatMap((way) => [
      way,
      ...options
        .filter((o) => way.least + o.least <= slot.max)
        .map((o) => ({
          taken: [...way.taken, ...o.taken],
          groups: [...way.groups, name],
          least: way.least + o.least,
          most: way.most + o.most,
        })),
    ]);
    if (ways.length > MAX_WAYS) break;
  }
  return ways.filter((w) => w.most >= slot.min);
}

/** The ways to fill the slots, each with whether it can be paid for; null when there are too many. `payable` is asked once for each total of discounts and taxes. */
function waysToFill(
  slots: readonly CostSlot[],
  changes: readonly CostByTargets[],
  payable: (targets: readonly ChosenTarget[]) => boolean,
): {
  readonly all: readonly Way[];
  readonly good: readonly Way[];
  readonly totals: string[];
} | null {
  const byTarget = groupsOf(slots, changes);
  let all: Way[] = [{ taken: [], groups: [] }];
  for (const slot of slots) {
    const groups = [...new Set(slot.legal.flatMap((t) => byTarget.get(keyOf(t)) ?? []))];
    const next: Way[] = [];
    for (const way of all) {
      for (const fill of fillSlot(slot, groups, way.taken)) {
        next.push({ taken: [...way.taken, ...fill.taken], groups: [...way.groups, fill.groups] });
      }
      if (next.length > MAX_WAYS) return null;
    }
    all = next;
  }
  const answers = new Map<string, boolean>();
  const good = all.filter(({ taken }) => {
    const total = costOfTargets(changes, taken);
    const found = answers.get(total);
    if (found !== undefined) return found;
    const answer = payable(taken);
    answers.set(total, answer);
    return answer;
  });
  return { all, good, totals: [...answers].flatMap(([total, ok]) => (ok ? [total] : [])) };
}

/** Whether some way to fill the slots can be paid for (CR 601.2h). */
export function someTargetsPayable(
  slots: readonly CostSlot[],
  adjusters: readonly TargetAdjuster[],
  payable: (targets: readonly ChosenTarget[]) => boolean,
): boolean {
  const ways = waysToFill(slots, changesOf(slots, adjusters), payable);
  return ways === null || ways.good.length > 0;
}

/**
 * The slots of a target question narrowed to the targets the cost can be paid with, and which choices of them can be when that is not all of them (`TargetsDecision.affordable`). A
 * target in no way that can be paid for is not offered, and an optional slot that every such way fills has to be filled. The slots are left as they are when no discount and no tax
 * reads the targets.
 */
export function affordableSlots(
  specs: readonly TargetChoiceSpec[],
  adjusters: readonly TargetAdjuster[],
  payable: (targets: readonly ChosenTarget[]) => boolean,
): Pick<TargetsDecision, 'specs' | 'affordable'> {
  if (adjusters.length === 0) return { specs };
  const changes = changesOf(specs, adjusters);
  const ways = waysToFill(specs, changes, payable);
  if (ways === null || ways.good.length === ways.all.length) return { specs };
  const byTarget = groupsOf(specs, changes);
  const narrowed = specs.map((spec, slot): TargetChoiceSpec => {
    const open = new Set(ways.good.flatMap((way) => way.groups[slot] ?? []));
    const mustFill =
      ways.good.length > 0 && ways.good.every((way) => (way.groups[slot] ?? []).length > 0);
    return {
      ...spec,
      min: mustFill ? Math.max(1, spec.min) : spec.min,
      legal: spec.legal.filter((t) => open.has(byTarget.get(keyOf(t))?.name ?? '')),
    };
  });
  // The slots say it all when every way to fill what is left of them can be paid for, as with one target that gives the discount.
  const left = waysToFill(narrowed, changesOf(narrowed, adjusters), payable);
  return left !== null && left.good.length === left.all.length
    ? { specs: narrowed }
    : { specs: narrowed, affordable: { changes, totals: ways.totals } };
}
