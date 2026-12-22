/** Declare attackers (CR 508.1): the attack set the player is building, as pure reducers. */
import type {
  AttackTarget,
  DeclareAttackersDecision,
  ObjectId,
  SeatId,
} from '@commander-arena/engine';
import { sameAttackTarget } from './lookup';

export interface AttackPick {
  readonly attacker: ObjectId;
  readonly target: AttackTarget;
}

type Candidates = DeclareAttackersDecision['candidates'];

function candidateOf(candidates: Candidates, id: ObjectId): Candidates[number] | undefined {
  return candidates.find((c) => c.attacker === id);
}

/** The target a newly chosen attacker gets: the preferred one if legal, else a player, else any. */
export function defaultAttackTarget(
  targets: readonly AttackTarget[],
  preferred: AttackTarget | null,
): AttackTarget | null {
  if (preferred !== null) {
    const match = targets.find((t) => sameAttackTarget(t, preferred));
    if (match !== undefined) return match;
  }
  return targets.find((t) => t.kind === 'player') ?? targets[0] ?? null;
}

/**
 * The creatures that must attack and stay in the attack: every one in `mustAttack` (CR 508.1d), unless "No more than N creatures can attack each combat" (CR 508.1c)
 * lets fewer attack than must. Then the player picks which of them attack (the engine checks that the declaration obeys as many requirements as it could) and none is
 * held in.
 */
export function heldAttackers(
  decision: Pick<DeclareAttackersDecision, 'mustAttack' | 'maxAttackers'>,
): readonly ObjectId[] {
  return decision.maxAttackers !== undefined && decision.mustAttack.length > decision.maxAttackers
    ? []
    : decision.mustAttack;
}

/**
 * The attack a declaration starts with: every creature that attacks each combat if able
 * (`mustAttack`, CR 508.1d), at the preferred target where it can, as many as the limit on attackers lets attack (CR 508.1c; `mustAttack` lists the creatures under
 * the most requirements first). The engine refuses a declaration that obeys fewer requirements than it could, so the held ones cannot be taken out (`toggleAttacker`).
 */
export function requiredAttacks(
  decision: Pick<DeclareAttackersDecision, 'candidates' | 'mustAttack' | 'maxAttackers'>,
  preferred: AttackTarget | null,
): readonly AttackPick[] {
  return decision.mustAttack
    .flatMap((attacker) => {
      const c = decision.candidates.find((x) => x.attacker === attacker);
      const target = c === undefined ? null : defaultAttackTarget(c.targets, preferred);
      return target === null ? [] : [{ attacker, target }];
    })
    .slice(0, decision.maxAttackers ?? decision.mustAttack.length);
}

/** True when this creature must be declared as an attacker (CR 508.1d) and cannot be taken out (`heldAttackers`). */
export function isRequiredAttacker(
  decision: Pick<DeclareAttackersDecision, 'mustAttack' | 'maxAttackers'>,
  id: ObjectId,
): boolean {
  return heldAttackers(decision).includes(id);
}

/**
 * Click on a candidate: attack with it (at the default target), or take it out of the attack. A
 * creature in `required` ("attacks each combat if able") stays in the attack.
 */
export function toggleAttacker(
  picks: readonly AttackPick[],
  candidates: Candidates,
  id: ObjectId,
  preferred: AttackTarget | null,
  required: readonly ObjectId[] = [],
): readonly AttackPick[] {
  if (picks.some((p) => p.attacker === id)) {
    return required.includes(id) ? picks : picks.filter((p) => p.attacker !== id);
  }
  const candidate = candidateOf(candidates, id);
  if (candidate === undefined) return picks;
  const target = defaultAttackTarget(candidate.targets, preferred);
  return target === null ? picks : [...picks, { attacker: id, target }];
}

/** Changes what one chosen attacker attacks; a target the engine did not offer is ignored. */
export function setAttackTarget(
  picks: readonly AttackPick[],
  candidates: Candidates,
  attacker: ObjectId,
  target: AttackTarget,
): readonly AttackPick[] {
  const candidate = candidateOf(candidates, attacker);
  if (candidate === undefined || !candidate.targets.some((t) => sameAttackTarget(t, target))) {
    return picks;
  }
  return picks.map((p) => (p.attacker === attacker ? { attacker, target } : p));
}

/** Points every chosen attacker that may attack this player at that player. */
export function retargetAll(
  picks: readonly AttackPick[],
  candidates: Candidates,
  target: AttackTarget,
): readonly AttackPick[] {
  return picks.map((p) => {
    const ok = candidateOf(candidates, p.attacker)?.targets.some((t) =>
      sameAttackTarget(t, target),
    );
    return ok === true ? { attacker: p.attacker, target } : p;
  });
}

/** How many of the chosen attackers attack this target now. */
export function countAttackersAt(picks: readonly AttackPick[], target: AttackTarget): number {
  return picks.filter((p) => sameAttackTarget(p.target, target)).length;
}

/** How many of the chosen attackers the engine lets attack this target, whoever they attack now. */
export function countAttackersAble(
  picks: readonly AttackPick[],
  candidates: Candidates,
  target: AttackTarget,
): number {
  return picks.filter((p) =>
    candidateOf(candidates, p.attacker)?.targets.some((t) => sameAttackTarget(t, target)),
  ).length;
}

/**
 * Group aiming: makes exactly `count` of the chosen attackers attack `target` (clamped to the ones that may). Attackers already at the target
 * stay first; more are taken from the other chosen attackers that may attack it, in the order chosen, and extra ones at the target are
 * sent to `fallback` (or left alone when they cannot go there). Individual targets of the rest are not touched.
 */
export function sendAttackers(
  picks: readonly AttackPick[],
  candidates: Candidates,
  target: AttackTarget,
  count: number,
  fallback: AttackTarget | null,
): readonly AttackPick[] {
  const able = (p: AttackPick) =>
    candidateOf(candidates, p.attacker)?.targets.some((t) => sameAttackTarget(t, target)) === true;
  const want = Math.max(
    0,
    Math.min(Math.floor(count), countAttackersAble(picks, candidates, target)),
  );
  const there = picks.filter((p) => sameAttackTarget(p.target, target));
  let needed = want - there.length;
  const keep = new Set(there.slice(0, want).map((p) => p.attacker));
  const out = picks.map((p) => {
    if (sameAttackTarget(p.target, target)) {
      if (keep.has(p.attacker)) return p;
      const back =
        fallback === null
          ? null
          : defaultAttackTarget(candidateOf(candidates, p.attacker)?.targets ?? [], fallback);
      return back === null || sameAttackTarget(back, target)
        ? p
        : { attacker: p.attacker, target: back };
    }
    if (needed > 0 && able(p)) {
      needed -= 1;
      return { attacker: p.attacker, target };
    }
    return p;
  });
  return out;
}

/** "Attack with all": every candidate attacks, at the preferred target where it can. */
export function allOut(
  candidates: Candidates,
  preferred: AttackTarget | null,
): readonly AttackPick[] {
  return candidates.flatMap((c) => {
    const target = defaultAttackTarget(c.targets, preferred);
    return target === null ? [] : [{ attacker: c.attacker, target }];
  });
}

/** Players any candidate may attack: what a click on a player strip can mean. */
export function attackableSeats(candidates: Candidates): ReadonlySet<SeatId> {
  const seats = new Set<SeatId>();
  for (const c of candidates) for (const t of c.targets) if (t.kind === 'player') seats.add(t.seat);
  return seats;
}

/** Permanents (planeswalkers, battles) any candidate may attack: what a click on a tile can aim an attacker at. */
export function attackablePermanents(candidates: Candidates): ReadonlySet<ObjectId> {
  const objects = new Set<ObjectId>();
  for (const c of candidates) {
    for (const t of c.targets) if (t.kind === 'permanent') objects.add(t.object);
  }
  return objects;
}

/** The attack being built and the creature whose target the next click on a player or a permanent sets. */
export interface AttackAim {
  readonly attacks: readonly AttackPick[];
  /** The chosen attacker that is being aimed: the one picked last, or the one clicked since. Null when none is. */
  readonly aiming: ObjectId | null;
}

/**
 * Click on a candidate creature. One that is not attacking joins the attack and is the one aimed next. One that is attacking
 * is aimed by the click, and taken out of the attack by a second click while it is aimed (a creature in `required` stays).
 */
export function clickAttackCandidate(
  aim: AttackAim,
  candidates: Candidates,
  id: ObjectId,
  preferred: AttackTarget | null,
  required: readonly ObjectId[] = [],
): AttackAim {
  const attacking = aim.attacks.some((p) => p.attacker === id);
  if (attacking && aim.aiming !== id) return { attacks: aim.attacks, aiming: id };
  const attacks = toggleAttacker(aim.attacks, candidates, id, preferred, required);
  return { attacks, aiming: attacks.some((p) => p.attacker === id) ? id : null };
}

/**
 * Click on a player or on a planeswalker or battle: it becomes what the aimed creature attacks, and what the next creature
 * chosen attacks. `refused` is true when a creature is aimed and may not attack it (the engine did not offer the target).
 */
export function aimAt(
  aim: AttackAim,
  candidates: Candidates,
  target: AttackTarget,
): { readonly attacks: readonly AttackPick[]; readonly refused: boolean } {
  const aimed = aim.aiming === null ? undefined : candidateOf(candidates, aim.aiming);
  if (
    aim.aiming === null ||
    aimed === undefined ||
    !aim.attacks.some((p) => p.attacker === aim.aiming)
  ) {
    return { attacks: aim.attacks, refused: false };
  }
  const attacks = setAttackTarget(aim.attacks, candidates, aim.aiming, target);
  return { attacks, refused: attacks === aim.attacks };
}

export function attackedSeats(picks: readonly AttackPick[]): ReadonlySet<SeatId> {
  const seats = new Set<SeatId>();
  for (const p of picks) if (p.target.kind === 'player') seats.add(p.target.seat);
  return seats;
}

/** "Grizzly Bears must attack each combat if able." / "A and B must attack each combat if able." */
export function mustAttackText(names: readonly string[]): string {
  const who =
    names.length <= 1
      ? (names[0] ?? 'it')
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${who} must attack each combat if able.`;
}

/** "A is goaded by B: it attacks each combat if able, and a player other than B if able." (CR 701.15b) */
export function goadedText(name: string, goaders: readonly string[]): string {
  const by = goaders.join(' and ');
  return `${name} is goaded by ${by}: it attacks each combat if able, and a player other than ${by} if able.`;
}

export function attackButtonLabel(count: number): string {
  return count === 0 ? 'No Attack' : `Declare attackers (${count})`;
}
