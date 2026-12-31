/**
 * Helpers shared by agents for choosing among the engine's legal actions.
 */
import {
  type Action,
  type AttackTarget,
  type DeclareAttackersDecision,
  type DeclareBlockersDecision,
  legalActionsForDecision,
  type ObjectId,
  type PendingDecision,
} from '@commander-arena/engine';

/**
 * The legal actions an agent should consider, best class first: real plays, then `cancel`, then
 * `concede`. A random agent never cancels a cast or concedes while a real play exists (a random
 * cancel loop can stall a cast), and concedes only when nothing else is legal.
 */
export function preferredActions(decision: PendingDecision): Action[] {
  const legal = legalActionsForDecision(decision);
  const plays = legal.filter((a) => a.kind !== 'concede' && a.kind !== 'cancel');
  if (plays.length > 0) return plays;
  const cancels = legal.filter((a) => a.kind === 'cancel');
  if (cancels.length > 0) return cancels;
  return legal;
}

/**
 * The first legal action, preferring real plays: the safe choice used when a handler fails. If
 * the engine lists nothing at all, conceding is the only action it always accepts.
 */
export function firstSafeAction(decision: PendingDecision): Action {
  return preferredActions(decision)[0] ?? { kind: 'concede' };
}

/**
 * The first legal action, in the order of `preferredActions` but with `cancel` kept after the plays, for which `attempt` gives a value (not null), with that value: the
 * fallback of an answer the engine refused. Every legal action is tried, plays before `cancel` before
 * `concede`; trying only the first left a game stuck when that one was refused too. Null when none is.
 */
export function firstAcceptedAction<T>(
  decision: PendingDecision,
  attempt: (action: Action) => T | null,
): { readonly action: Action; readonly value: T } | null {
  const legal = legalActionsForDecision(decision);
  const ordered = [
    ...legal.filter((a) => a.kind !== 'cancel' && a.kind !== 'concede'),
    ...legal.filter((a) => a.kind === 'cancel'),
    { kind: 'concede' } as const,
  ];
  for (const action of ordered) {
    const value = attempt(action);
    if (value !== null) return { action, value };
  }
  return null;
}

/**
 * The cost of attacking (CR 508.1h, D-125): trims a declaration to what the decision's `attackCosts` says can be
 * paid for. Each taxed target takes at most `affordable` attackers, and only one taxed target is used (the
 * budget is for one); an attacker that does not fit goes to a target that costs nothing when it has one, and
 * otherwise stays home. A creature that must attack (`mustAttack`) is sent to a target that costs nothing,
 * since a player is not required to pay (CR 508.1d). Without a tax the declaration is returned as it is.
 */
export function withinAttackBudget(
  d: DeclareAttackersDecision,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
): { attacker: ObjectId; target: AttackTarget }[] {
  return notAttackingAlone(d, withinAttackCosts(d, attacks));
}

/**
 * "~ can't attack alone" (CR 506.5, 508.1a): a declaration whose only attacker is one of the decision's `cantAttackAlone` is joined by another candidate that can attack for free (the
 * first, in the decision's order), and is dropped when there is none or the limit is one creature.
 */
function notAttackingAlone(
  d: DeclareAttackersDecision,
  kept: { attacker: ObjectId; target: AttackTarget }[],
): { attacker: ObjectId; target: AttackTarget }[] {
  const [only] = kept;
  if (
    kept.length !== 1 ||
    only === undefined ||
    !(d.cantAttackAlone ?? []).includes(only.attacker)
  ) {
    return kept;
  }
  if (d.maxAttackers !== undefined && d.maxAttackers < 2) return [];
  const same = (a: AttackTarget, b: AttackTarget) => JSON.stringify(a) === JSON.stringify(b);
  for (const c of d.candidates) {
    if (c.attacker === only.attacker) continue;
    const free = c.targets.find(
      (t) =>
        (d.attackCosts ?? []).every(
          (x) =>
            !same(x.target, t) || (x.attackers !== undefined && !x.attackers.includes(c.attacker)),
        ) &&
        (d.attackLimits ?? []).every(
          (l) => !same(l.target, t) || l.max >= (same(only.target, t) ? 2 : 1),
        ),
    );
    if (free !== undefined) return [...kept, { attacker: c.attacker, target: free }];
  }
  return [];
}

function withinAttackCosts(
  d: DeclareAttackersDecision,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
): { attacker: ObjectId; target: AttackTarget }[] {
  // "No more than N creatures can attack each combat" (CR 508.1c): the first N of the declaration, a creature that must attack kept before the others, in the order of
  // `mustAttack` (the creatures under the most requirements first, CR 508.1d).
  const rank = (a: { attacker: ObjectId }) => d.mustAttack.indexOf(a.attacker);
  const capped =
    d.maxAttackers === undefined || attacks.length <= d.maxAttackers
      ? [...attacks]
      : [
          ...attacks
            .filter((a) => d.mustAttack.includes(a.attacker))
            .sort((a, b) => rank(a) - rank(b)),
          ...attacks.filter((a) => !d.mustAttack.includes(a.attacker)),
        ].slice(0, d.maxAttackers);
  const same = (a: AttackTarget, b: AttackTarget) => JSON.stringify(a) === JSON.stringify(b);
  // "No more than N creatures can attack ~ each combat" (CR 508.1c): a permanent takes at most N attackers; one that does not fit goes to another target it can attack, else stays home.
  const limits = d.attackLimits ?? [];
  const filled = new Map<string, number>();
  const room = (t: AttackTarget) => {
    const l = limits.find((x) => same(x.target, t));
    return l === undefined || (filled.get(JSON.stringify(t)) ?? 0) < l.max;
  };
  const take = (attacker: ObjectId, t: AttackTarget) => {
    filled.set(JSON.stringify(t), (filled.get(JSON.stringify(t)) ?? 0) + 1);
    return [{ attacker, target: t }];
  };
  const kept =
    limits.length === 0
      ? capped
      : capped.flatMap((a) => {
          if (room(a.target)) return take(a.attacker, a.target);
          const other = d.candidates
            .find((c) => c.attacker === a.attacker)
            ?.targets.find((t) => room(t));
          return other === undefined ? [] : take(a.attacker, other);
        });
  const costs = d.attackCosts ?? [];
  // CR 508.1d (Seeker of Slaanesh): the player must attack with at least one creature if able: when the plan keeps none, the first creature that can attack for free goes to its first free target.
  if (kept.length === 0 && d.mustAttackWithOne === true) {
    for (const c of d.candidates) {
      const free = c.targets.find(
        (t) =>
          costs.find(
            (x) =>
              same(x.target, t) && (x.attackers === undefined || x.attackers.includes(c.attacker)),
          ) === undefined && room(t),
      );
      if (free !== undefined) return take(c.attacker, free);
    }
    return kept;
  }
  if (costs.length === 0) return kept;
  // The cost `attacker` pays at `t`: none when the target is free, or when its tax is on other creatures only (`attackers`).
  const taxedFor = (attacker: ObjectId, t: AttackTarget) =>
    costs.find(
      (c) => same(c.target, t) && (c.attackers === undefined || c.attackers.includes(attacker)),
    );
  // A target that costs nothing and still has room under an attack limit (a creature sent there joins the count).
  const freeTarget = (attacker: ObjectId) =>
    d.candidates
      .find((c) => c.attacker === attacker)
      ?.targets.find((t) => taxedFor(attacker, t) === undefined && room(t));
  let using: AttackTarget | null = null;
  let used = 0;
  return kept.flatMap((a) => {
    const cost = taxedFor(a.attacker, a.target);
    if (cost === undefined) return [a];
    const free = freeTarget(a.attacker);
    const mustPay = !d.mustAttack.includes(a.attacker);
    if (mustPay && (using === null || same(using, a.target)) && used < cost.affordable) {
      using = a.target;
      used += 1;
      return [a];
    }
    return free === undefined ? [] : take(a.attacker, free);
  });
}

/**
 * CR 509.1c (D-206), 509.1b (D-572): maximize the satisfiable attacker and blocker requirements together. The decision sets are small, so
 * enumerate legal assignments for the free blockers while keeping the agent's existing choices fixed.
 */
export function withRequiredBlocks(
  d: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { blocker: ObjectId; attacker: ObjectId }[] {
  const kept = givingWay(d, blocks);
  // CR 509.1c (Treeshaker Chimera): a creature able to block a lure must block it, so a block the agent chose elsewhere for such a creature may have to give way:
  // the declaration that moves those creatures is used when it obeys more requirements.
  const lures = new Set(
    d.attackers.filter((a) => a.mustBeBlockedByAll === true).map((a) => a.attacker),
  );
  // The same for a creature required to block one attacker (`requireBlockOf`), and, under a limit on blockers, for any choice that leaves no room for the required ones.
  const bound = d.candidates.filter((c) => c.mustBlockAttackers !== undefined);
  if (lures.size === 0 && bound.length === 0 && d.maxBlockers === undefined) return kept.blocks;
  const ableToBlockLure = new Set(
    d.candidates.filter((c) => c.canBlock.some((a) => lures.has(a))).map((c) => c.blocker),
  );
  const elsewhere = (b: { blocker: ObjectId; attacker: ObjectId }) =>
    bound.some(
      (c) => c.blocker === b.blocker && c.mustBlockAttackers?.includes(b.attacker) === false,
    );
  const moved = completeRequiredBlocks(
    d,
    d.maxBlockers === undefined
      ? blocks.filter(
          (b) => (lures.has(b.attacker) || !ableToBlockLure.has(b.blocker)) && !elsewhere(b),
        )
      : [],
  );
  return moved.score > kept.score ? moved.blocks : kept.blocks;
}

/**
 * CR 509.1c: when an attacker that must be blocked (or blocked by one of a group) is left without its block, a creature the agent sent elsewhere gives way to it: one
 * chosen block at a time first, then every one by a creature that could block it. The first declaration that obeys the most requirements is used.
 */
function givingWay(
  d: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): ReturnType<typeof completeRequiredBlocks> {
  let best = completeRequiredBlocks(d, blocks);
  const unmet = new Set(
    d.attackers
      .filter((a) => {
        const by = best.blocks.filter((b) => b.attacker === a.attacker).map((b) => b.blocker);
        return (
          (a.mustBeBlocked === true && by.length === 0) ||
          a.mustBeBlockedBy?.some((ids) => !ids.some((id) => by.includes(id))) === true
        );
      })
      .map((a) => a.attacker),
  );
  if (unmet.size === 0) return best;
  const movable = blocks.filter(
    (b) =>
      !unmet.has(b.attacker) &&
      d.candidates.some((c) => c.blocker === b.blocker && c.canBlock.some((a) => unmet.has(a))),
  );
  for (const leave of [...movable.map((b) => [b]), movable]) {
    const moved = completeRequiredBlocks(
      d,
      blocks.filter((b) => !leave.includes(b)),
    );
    if (moved.score > best.score) best = moved;
  }
  return best;
}

/** Whether blocking with `blocker` costs mana (CR 509.1d): the decision's `blockCost` names it, or names every candidate. */
export function paysToBlock(d: DeclareBlockersDecision, blocker: ObjectId): boolean {
  const cost = d.blockCost;
  return (
    cost !== undefined &&
    cost.cost.length > 0 &&
    (cost.blockers === undefined || cost.blockers.includes(blocker))
  );
}

function completeRequiredBlocks(
  all: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { blocks: { blocker: ObjectId; attacker: ObjectId }[]; score: number } {
  // CR 509.1c: no player is required to pay a cost to block, so the requirements bind only the creatures that block for free.
  const d = { ...all, candidates: all.candidates.filter((c) => !paysToBlock(all, c.blocker)) };
  if (
    d.candidates.length === 0 ||
    (!d.attackers.some(
      (a) =>
        a.mustBeBlocked === true ||
        a.mustBeBlockedByAll === true ||
        a.mustBeBlockedBy !== undefined,
    ) &&
      !d.candidates.some((c) => c.mustBlock === true || c.mustBlockAttackers !== undefined))
  ) {
    return { blocks: [...blocks], score: 0 };
  }
  const fixed = [...blocks];
  const requiredAttackers = d.attackers.filter((a) => a.mustBeBlocked === true);
  const requiredBlockers = d.candidates.filter((c) => c.mustBlock === true);
  const supportTargets = new Set(requiredBlockers.flatMap((c) => c.canBlock));
  // CR 509.1c (Treeshaker Chimera): every creature able to block a lure is a requirement of its own; a block of a lure obeys one.
  const lures = new Set(
    d.attackers.filter((a) => a.mustBeBlockedByAll === true).map((a) => a.attacker),
  );
  const lureRequirements = d.candidates.reduce(
    (n, c) => n + c.canBlock.filter((a) => lures.has(a)).length,
    0,
  );
  // CR 509.1c (`requireBlockOf`): each required block of one attacker by one creature is a requirement of its own.
  const specific = (b: { blocker: ObjectId; attacker: ObjectId }) =>
    d.candidates
      .find((c) => c.blocker === b.blocker)
      ?.mustBlockAttackers?.filter((a) => a === b.attacker).length ?? 0;
  const specificMet = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    assignment.reduce((n, b) => n + specific(b), 0);
  const specificTotal = d.candidates.reduce((n, c) => n + (c.mustBlockAttackers?.length ?? 0), 0);
  // CR 509.1c ("must be blocked by a Dalek if able"): one requirement for each listed group of creatures.
  const needs = d.attackers.flatMap((a) =>
    (a.mustBeBlockedBy ?? []).map((ids) => ({ attacker: a.attacker, ids })),
  );
  const needsMet = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    needs.map((n) =>
      assignment.some((b) => b.attacker === n.attacker && n.ids.includes(b.blocker)),
    );
  const score = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    requiredAttackers.filter(
      (a) => assignment.filter((b) => b.attacker === a.attacker).length >= a.minBlockers,
    ).length +
    requiredBlockers.filter(
      (c) => c.mustBlock === true && assignment.some((b) => b.blocker === c.blocker),
    ).length +
    assignment.filter((b) => lures.has(b.attacker)).length +
    needsMet(assignment).filter((met) => met).length +
    specificMet(assignment);
  const valid = (assignment: readonly { blocker: ObjectId; attacker: ObjectId }[]) =>
    new Set(assignment.map((b) => b.blocker)).size <= (d.maxBlockers ?? Number.POSITIVE_INFINITY) &&
    d.attackers.every((a) => {
      const count = assignment.filter((b) => b.attacker === a.attacker).length;
      return (
        count === 0 ||
        (count >= a.minBlockers && (a.maxBlockers === undefined || count <= a.maxBlockers))
      );
    });
  const total =
    requiredAttackers.length +
    requiredBlockers.length +
    lureRequirements +
    specificTotal +
    needs.length;
  const fixedCounts = new Map<ObjectId, number>();
  for (const block of fixed)
    fixedCounts.set(block.attacker, (fixedCounts.get(block.attacker) ?? 0) + 1);
  const normalizedFixed = fixed.filter((block) => {
    const attacker = d.attackers.find((a) => a.attacker === block.attacker);
    const count = fixedCounts.get(block.attacker) ?? 0;
    return (
      attacker === undefined ||
      (count >= attacker.minBlockers &&
        (attacker.maxBlockers === undefined || count <= attacker.maxBlockers))
    );
  });
  const fixedValid = valid(normalizedFixed);
  const used = new Set(normalizedFixed.map((b) => b.blocker));
  const free = d.candidates.filter(
    (c) =>
      !used.has(c.blocker) &&
      (c.mustBlock === true ||
        c.mustBlockAttackers !== undefined ||
        c.canBlock.some(
          (attacker) =>
            requiredAttackers.some((a) => a.attacker === attacker) ||
            needs.some((n) => n.attacker === attacker) ||
            lures.has(attacker) ||
            supportTargets.has(attacker),
        )),
  );
  free.sort((a, b) => Number(b.mustBlock === true) - Number(a.mustBlock === true));
  let best = [...normalizedFixed];
  let bestScore = fixedValid ? score(best) : -1;
  let complete = bestScore === total;
  const attackerIds = d.attackers.map((a) => a.attacker);
  const visited = new Set<string>();
  const search = (index: number, assignment: { blocker: ObjectId; attacker: ObjectId }[]) => {
    if (complete) return;
    const key = `${index}|${attackerIds
      .map((attacker) => assignment.filter((b) => b.attacker === attacker).length)
      .join(
        ',',
      )}|${requiredBlockers.filter((c) => assignment.some((b) => b.blocker === c.blocker)).length}|${specificMet(assignment)}|${needsMet(assignment).map(Number).join('')}|${assignment.length}`;
    if (visited.has(key)) return;
    visited.add(key);
    if (index === free.length) {
      if (valid(assignment) && score(assignment) > bestScore) {
        best = [...assignment];
        bestScore = score(assignment);
        complete = bestScore === total;
      }
      return;
    }
    const candidate = free[index];
    if (candidate === undefined) return;
    for (const attacker of candidate.canBlock) {
      const restriction = d.attackers.find((a) => a.attacker === attacker);
      const count = assignment.filter((b) => b.attacker === attacker).length;
      if (restriction?.maxBlockers !== undefined && count >= restriction.maxBlockers) continue;
      assignment.push({ blocker: candidate.blocker, attacker });
      search(index + 1, assignment);
      assignment.pop();
      if (complete) return;
    }
    search(index + 1, assignment);
  };
  search(0, normalizedFixed);
  return {
    blocks: [...best.filter((b) => !used.has(b.blocker)), ...normalizedFixed],
    score: bestScore,
  };
}

/**
 * The cost of blocking (CR 509.1d, D-149): trims a declaration to what the decision's `blockCost` says can be paid for, the first
 * `affordable` blocking creatures that pay (every one, or those `blockers` names) in the order given (the casual agent lists the attackers it fears most first). An attacker left with
 * fewer blockers than it needs (menace) is not blocked at all. Without a tax the declaration is returned as it is.
 */
export function withinBlockBudget(
  d: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { blocker: ObjectId; attacker: ObjectId }[] {
  return notBlockingAlone(d, withinBlockCosts(d, blocks));
}

/**
 * "~ can't block alone" (CR 506.5, 509.1a): a declaration whose only blocker is one of the decision's `cantBlockAlone` is joined by another candidate that blocks for free (the first that
 * can block an attacker needing no more than one blocker), and is dropped when there is none or the limit is one creature.
 */
function notBlockingAlone(
  d: DeclareBlockersDecision,
  kept: { blocker: ObjectId; attacker: ObjectId }[],
): { blocker: ObjectId; attacker: ObjectId }[] {
  const [only] = kept;
  const blockers = new Set(kept.map((b) => b.blocker));
  if (
    blockers.size !== 1 ||
    only === undefined ||
    !(d.cantBlockAlone ?? []).includes(only.blocker)
  ) {
    return kept;
  }
  if (d.maxBlockers !== undefined && d.maxBlockers < 2) return [];
  const need = new Map(d.attackers.map((a) => [a.attacker, a.minBlockers] as const));
  for (const c of d.candidates) {
    if (c.blocker === only.blocker || paysToBlock(d, c.blocker)) continue;
    const attacker = c.canBlock.find((a) => (need.get(a) ?? 1) <= 1);
    if (attacker !== undefined) return [...kept, { blocker: c.blocker, attacker }];
  }
  return [];
}

function withinBlockCosts(
  d: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): { blocker: ObjectId; attacker: ObjectId }[] {
  const required = withRequiredBlocks(d, blocks);
  if (d.blockCost === undefined && d.maxBlockers === undefined) return required;
  // "No more than N creatures can block each combat" (CR 509.1b): the first N blockers. Only the creatures that pay count against `affordable` (CR 509.1d); the others block
  // for free.
  let paid = 0;
  const blockers = new Set<ObjectId>();
  const kept = required.filter((b) => {
    if (blockers.has(b.blocker)) return true;
    if (d.maxBlockers !== undefined && blockers.size >= d.maxBlockers) return false;
    if (paysToBlock(d, b.blocker)) {
      if (paid >= (d.blockCost?.affordable ?? 0)) return false;
      paid += 1;
    }
    blockers.add(b.blocker);
    return true;
  });
  const count = new Map<ObjectId, number>();
  for (const b of kept) count.set(b.attacker, (count.get(b.attacker) ?? 0) + 1);
  const need = new Map(d.attackers.map((a) => [a.attacker, a.minBlockers] as const));
  return kept.filter((b) => (count.get(b.attacker) ?? 0) >= (need.get(b.attacker) ?? 1));
}
