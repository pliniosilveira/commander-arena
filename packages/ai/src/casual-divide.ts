/**
 * CasualAgent and a division announced with the targets (CR 601.2d, D-145): "deals X damage divided as you choose among any number of
 * target creatures". The engine lists the total (`TargetChoiceSpec.divide`) and wants a `share` of at least 1 on each target chosen, adding
 * up to it. The agent kills as many of the opposing things as the total allows, the cheapest to kill first, and puts what is left on the
 * last of them; it never aims the damage at its own creatures or itself unless the slot needs a target (`min`) and nothing else is legal.
 */
import type {
  Action,
  ChosenTarget,
  GameView,
  TargetChoiceSpec,
  TargetsDecision,
} from '@commander-arena/engine';
import { chooseTargets } from './casual-choices';
import { findObject, isCreature, powerOf, toughnessOf } from './casual-view';

/** What it takes to kill the target: the damage left before lethal for a creature, the life of a player, a little for anything else. */
function toKill(view: GameView, t: ChosenTarget): number {
  if (t.kind === 'player') return Math.max(1, view.seats.find((s) => s.id === t.seat)?.life ?? 1);
  const o = findObject(view, t.id);
  if (o === undefined) return 1;
  return isCreature(o) ? Math.max(1, toughnessOf(o) - o.damage) : 1;
}

const hostile = (view: GameView, t: ChosenTarget): boolean => {
  if (t.kind === 'player') return t.seat !== view.viewer;
  const o = findObject(view, t.id);
  return o !== undefined && o.controller !== view.viewer && isCreature(o);
};

/** The viewer's creature with the most power among the legal targets of the slot. */
function strongestOwn(view: GameView, spec: TargetChoiceSpec): ChosenTarget | undefined {
  return spec.legal
    .flatMap((t) => {
      const o = t.kind === 'object' ? findObject(view, t.id) : undefined;
      return o !== undefined && o.controller === view.viewer && isCreature(o) ? [{ t, o }] : [];
    })
    .sort((x, y) => powerOf(y.o) - powerOf(x.o))[0]?.t;
}

/** The targets of one slot with the shares that add up to its total, or none when the total is 0. */
function divideSlot(view: GameView, spec: TargetChoiceSpec): ChosenTarget[] {
  const total = spec.divide ?? 0;
  if (total <= 0 || spec.max <= 0) return [];
  // "Up to that many" (CR 601.2d) is a gift of counters: all of it on the strongest creature of its own, or nothing when it has none.
  if (spec.divideUpTo === true && spec.min === 0) {
    const best = strongestOwn(view, spec);
    return best === undefined ? [] : [{ ...best, share: total }];
  }
  // Damage prevented (Angel of Salvation): all of it on itself, or else on its strongest creature, then what the slot needs.
  if (spec.dividePrevents === true) {
    const self = spec.legal.find((t) => t.kind === 'player' && t.seat === view.viewer);
    const best = self ?? strongestOwn(view, spec);
    if (best !== undefined) return [{ ...best, share: total }];
  }
  const ranked = spec.legal
    .map((t, index) => ({ t, index, need: toKill(view, t), foe: hostile(view, t) }))
    .filter((r) => r.foe)
    .sort((a, b) => a.need - b.need || a.index - b.index);
  const picked: ChosenTarget[] = [];
  let left = total;
  for (const r of ranked) {
    if (left <= 0 || picked.length >= spec.max) break;
    const share = Math.min(r.need, left);
    picked.push({ ...r.t, share });
    left -= share;
  }
  const last = picked[picked.length - 1];
  if (last !== undefined && spec.divideUpTo !== true) {
    // What is left goes on the last target: all of the division is given out (CR 601.2d).
    picked[picked.length - 1] = { ...last, share: (last.share ?? 0) + left };
    return picked;
  }
  // No opposing target: only a slot that needs one is filled, with the first legal targets.
  return spec.legal.slice(0, Math.max(0, Math.min(spec.min, total))).map((t, i, all) => ({
    ...t,
    share: i === all.length - 1 ? total - (all.length - 1) : 1,
  }));
}

/** The answer to a targets decision with a division, or null when no slot divides anything. */
export function chooseDividedTargets(view: GameView, d: TargetsDecision): Action | null {
  if (!d.specs.some((s) => s.divide !== undefined)) return null;
  const others = d.specs.filter((s) => s.divide === undefined);
  const base: ChosenTarget[] = [];
  if (others.length > 0) {
    const rest = chooseTargets(view, { ...d, specs: others });
    if (rest.kind === 'chooseTargets') base.push(...rest.targets);
  }
  const divided = d.specs.filter((s) => s.divide !== undefined).flatMap((s) => divideSlot(view, s));
  return { kind: 'chooseTargets', targets: [...base, ...divided] };
}
