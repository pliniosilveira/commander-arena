/**
 * Whether an answer to a target question is legal (CR 601.2c, 601.2d, 601.2h): the rules of each slot and between the slots, what the choice costs, and the division.
 */
import type { ChosenTarget } from '../state/chosen';
import type { CostByTargets, TargetChoiceSpec, TargetsDecision } from '../state/decisions';
import { sameTarget, shareACreatureType } from './select';

/** The tag of a target that lets the spell be cast now ("as though it had flash if it targets a commander", CR 601.3b, 601.3d): it changes when the spell may be cast, not its cost. */
export const FLASH_TAG = 'flash';

export const keyOfTarget = (t: ChosenTarget): string =>
  t.kind === 'object' ? t.id : `seat ${t.seat}`;

/** What a choice of targets brings, added up, as text: two choices with the same text cost the same and may be cast at the same time. */
export function costOfTargets(
  changes: readonly CostByTargets[],
  chosen: readonly ChosenTarget[],
): string {
  const keys = new Set(chosen.map(keyOfTarget));
  let more = 0;
  let less = 0;
  const tags: string[] = [];
  for (const c of changes) {
    const here = c.targets.filter((t) => keys.has(keyOfTarget(t))).length;
    if (here < c.needs) continue;
    more += c.more;
    less += c.less;
    if (c.tag !== undefined) tags.push(c.tag);
  }
  return `+${more} -${less} ${tags.sort().join()}`.trim();
}

/**
 * Why the spell or ability cannot be cast with these targets although each is legal, or null when it can (`TargetsDecision.affordable`): `timing` when none of them lets it be cast now
 * (CR 601.3d), `cost` when the total cost with them cannot be paid (CR 601.2h).
 */
export function targetsRefusal(
  pending: Pick<TargetsDecision, 'affordable'>,
  chosen: readonly ChosenTarget[],
): 'timing' | 'cost' | null {
  const { affordable } = pending;
  if (affordable === undefined) return null;
  const { changes, totals } = affordable;
  if (totals.includes(costOfTargets(changes, chosen))) return null;
  const timing = changes.filter((c) => c.tag === FLASH_TAG);
  return timing.length > 0 && costOfTargets(timing, chosen) === costOfTargets([], chosen)
    ? 'timing'
    : 'cost';
}

const REFUSALS = {
  timing: 'None of those targets lets the spell be cast now',
  cost: 'You cannot pay for the spell with those targets',
} as const;

/** The same object or player, whatever the slot each was chosen for. */
function sameTargetOf(a: ChosenTarget, b: ChosenTarget): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'object' ? a.id === (b as typeof a).id : a.seat === (b as typeof a).seat;
}

/**
 * Why `chosen` breaks the rules of the slots, or null when it does not: each slot gets between its bounds of legal targets, never the same target twice in one slot (CR 601.2c), and
 * what a slot says of its own targets together and of those of another slot holds. The division is not looked at.
 */
export function slotsError(
  pending: { readonly specs: readonly TargetChoiceSpec[] },
  chosen: readonly ChosenTarget[],
): string | null {
  for (const spec of pending.specs) {
    const picks = chosen.filter((t) => t.specId === spec.specId);
    if (picks.length < spec.min || picks.length > spec.max) {
      return `Choose ${spec.min} to ${spec.max} targets for ${spec.specId}`;
    }
    for (const [i, t] of picks.entries()) {
      if (!spec.legal.some((l) => sameTarget(l, t))) return 'That is not a legal target';
      if (picks.slice(0, i).some((p) => sameTarget(p, t))) return 'Targets must be different';
    }
    // CR 115.3 (D-151): "other targets": none is a target chosen for the slot this one differs from.
    if (spec.differentFrom !== undefined) {
      const others = chosen.filter((t) => t.specId === spec.differentFrom);
      if (picks.some((t) => others.some((o) => sameTargetOf(o, t)))) {
        return 'Those targets must be different from the other target';
      }
    }
    // CR 115.1, 109.4 (Breaking of the Fellowship): "another target creature that player controls": every target of the slot has the controller of the target of the slot named.
    if (spec.sameControllerAs !== undefined && picks.length > 0) {
      const named = pending.specs.find((s) => s.specId === spec.sameControllerAs);
      const first = chosen.find((t) => t.specId === spec.sameControllerAs);
      const groupOfPick = (s: Pick<TargetChoiceSpec, 'legal'> | undefined, t: ChosenTarget) => {
        const found = s?.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.group : undefined;
      };
      const wanted = first === undefined ? undefined : groupOfPick(named, first);
      if (wanted === undefined || picks.some((t) => groupOfPick(spec, t) !== wanted)) {
        return 'Choose targets controlled by the same player';
      }
    }
    // CR 115.1: "target cards from their graveyard": each card is in the graveyard of the player chosen for the slot `ownedBy` names.
    if (spec.ownedBy !== undefined && picks.length > 0) {
      const named = chosen.find((t) => t.specId === spec.ownedBy);
      const owners = picks.map((t) => spec.legal.find((l) => sameTarget(l, t)));
      if (
        named?.kind !== 'player' ||
        owners.some((l) => l?.kind !== 'object' || l.group !== named.seat)
      ) {
        return 'Choose cards from the graveyard of the targeted player';
      }
    }
    // CR 700.2d: "each mode must target a different player": none is a target chosen for a slot of another chosen mode.
    if (spec.differentFromAll !== undefined) {
      const others = chosen.filter((t) => spec.differentFromAll?.includes(t.specId));
      if (picks.some((t) => others.some((o) => sameTargetOf(o, t)))) {
        return 'Each mode must have different targets';
      }
    }
    // CR 115.1, 404.1 (Waste Management): "from a single graveyard": every card is in the graveyard of one player (the group of the legal list).
    if (spec.sameGroup === true) {
      const owners = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.group : undefined;
      });
      if (owners.some((g) => g === undefined || g !== owners[0])) {
        return 'Choose cards from a single graveyard';
      }
    }
    // D-149: at most one target for each opponent: two targets of one player's are refused (the group is read from the legal list).
    if (spec.onePerGroup === true) {
      const groups = picks.map((t) => spec.legal.find((l) => sameTarget(l, t)));
      const owners = groups.map((l) => (l?.kind === 'object' ? l.group : undefined));
      if (owners.some((g, i) => g !== undefined && owners.indexOf(g) !== i)) {
        return 'Choose at most one target for each opponent';
      }
    }
    // CR 115.1, 601.2c, 202.3 (Agadeem's Awakening): "that each have a different mana value".
    if (spec.differentManaValues === true) {
      const values = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.manaValue : undefined;
      });
      if (values.some((v, i) => v !== undefined && values.indexOf(v) !== i)) {
        return 'The targets must each have a different mana value';
      }
    }
    // CR 115.1, 208.1 (Reunion of the House): "with total power 10 or less": the powers of the targets chosen for the slot add up to no more than the limit.
    if (spec.totalPowerAtMost !== undefined) {
      const total = picks.reduce((sum, t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return sum + (found?.kind === 'object' ? (found.power ?? 0) : 0);
      }, 0);
      if (total > spec.totalPowerAtMost) {
        return `The targets must have total power ${spec.totalPowerAtMost} or less`;
      }
    }
    // CR 115.1, 202.3 (Rampaging Yao Guai): "with total mana value X or less": the mana values of the targets chosen for the slot add up to no more than the limit.
    if (spec.totalManaValueAtMost !== undefined) {
      const total = picks.reduce((sum, t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return sum + (found?.kind === 'object' ? (found.manaValue ?? 0) : 0);
      }, 0);
      if (total > spec.totalManaValueAtMost) {
        return `The targets must have total mana value ${spec.totalManaValueAtMost} or less`;
      }
    }
    // CR 115.1, 601.2c, 205.3m (Secret Tunnel): "that share a creature type": the targets chosen for the slot have a creature type in common.
    if (spec.shareCreatureType === true) {
      const lists = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? (found.creatureTypes ?? []) : [];
      });
      if (!shareACreatureType(lists)) return 'The targets must share a creature type';
    }
    // CR 115.1, 601.2c (V.A.T.S.): "with equal toughness": the targets chosen for the slot all have the same toughness.
    if (spec.equalToughness === true) {
      const toughnesses = picks.map((t) => {
        const found = spec.legal.find((l) => sameTarget(l, t));
        return found?.kind === 'object' ? found.toughness : undefined;
      });
      if (toughnesses.some((n) => n !== toughnesses[0])) {
        return 'The targets must all have the same toughness';
      }
    }
  }
  return null;
}

/**
 * Why `chosen` does not answer the decision, or null when it does: targets the spell can be cast with (`targetsRefusal`), the rules of the slots (`slotsError`), the division, and no
 * target for a slot the decision does not have.
 */
export function targetAnswerError(
  pending: Pick<TargetsDecision, 'specs' | 'affordable'>,
  chosen: readonly ChosenTarget[],
): string | null {
  const refusal = targetsRefusal(pending, chosen);
  if (refusal !== null) return REFUSALS[refusal];
  const broken = slotsError(pending, chosen);
  if (broken !== null) return broken;
  for (const spec of pending.specs) {
    const picks = chosen.filter((t) => t.specId === spec.specId);
    // CR 601.2d: the division is announced with the targets, each of them gets at least 1 and all of it is given out.
    const shares = picks.map((t) => t.share);
    if (spec.divide === undefined) {
      if (shares.some((s) => s !== undefined)) return 'Nothing is divided among those targets';
    } else if (picks.length > 0) {
      if (shares.some((s) => s === undefined || !Number.isSafeInteger(s) || s < 1)) {
        return 'Each target gets at least 1 of what is divided';
      }
      const given = shares.reduce((n: number, s) => n + (s ?? 0), 0);
      // CR 601.2d: "up to that many" may give out fewer; otherwise all of it is given out.
      if (spec.divideUpTo === true ? given > spec.divide : given !== spec.divide) {
        return spec.divideUpTo === true
          ? `Divide at most ${spec.divide} among the targets`
          : `Divide exactly ${spec.divide} among the targets`;
      }
    }
  }
  if (chosen.some((t) => !pending.specs.some((s) => s.specId === t.specId))) {
    return 'Unknown target slot';
  }
  return null;
}
