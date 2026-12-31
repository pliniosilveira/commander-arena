/**
 * Matching a plan to legal actions (issue 624): each function takes the pending decision, which lists what is
 * legal, and returns the action the plan asks for when it is among them, or null. Null never guesses: the
 * follower then hands the decision to its executor (the HeuristicAgent). Objects are matched by id; the one
 * exception is a card cast or played earlier in the same plan, whose id changed as it moved from the hand to the
 * battlefield (CR 400.7: it is a new object): an attacker, a permanent whose ability a later step activates, or a
 * target is found by the name it was cast under, among the seat's permanents that were not on the battlefield
 * just before it was cast (`movedId`).
 */
import {
  type Action,
  type AttackTarget,
  type ChooseModesDecision,
  type ChooseXDecision,
  type ChosenTarget,
  type DeclareAttackersDecision,
  type DeclareBlockersDecision,
  type GameView,
  type ObjectView,
  type PriorityDecision,
  type TargetsDecision,
  targetsRefusal,
} from '@commander-arena/engine';
import type { PlanBlock, PlanResponse, PlanStep, PlanTarget } from './plan-types';

/** A card the plan cast or played: its name, and the battlefield (by id) just before it was cast or played. */
export interface CastRecord {
  readonly name: string;
  readonly before: ReadonlySet<string>;
}

/**
 * The id the plan's `id` has now: `id` itself while some zone of the view shows it; for a card the plan cast or played
 * that left that zone, the seat's permanent of the same name that was not on the battlefield before (CR 400.7); else
 * `id`, which then matches nothing.
 */
export function movedId(id: string, view: GameView, cast: ReadonlyMap<string, CastRecord>): string {
  const record = cast.get(id);
  if (record === undefined || visibleIds(view).has(id)) return id;
  const found = view.battlefield.find(
    (o) => o.controller === view.viewer && o.name === record.name && !record.before.has(o.id),
  );
  return found?.id ?? id;
}

function visibleIds(view: GameView): Set<string> {
  return new Set(
    [
      ...view.battlefield,
      ...view.stack,
      ...view.exile,
      ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
    ].map((o) => o.id),
  );
}

/** The step with every object it names as it is now (`movedId`). */
export function stepNow(
  step: PlanStep,
  view: GameView,
  cast: ReadonlyMap<string, CastRecord>,
): PlanStep {
  if (cast.size === 0) return step;
  const now = (id: string) => movedId(id, view, cast);
  return {
    ...step,
    object: step.object === null ? null : now(step.object),
    targets: step.targets.map((t) =>
      t.object === null || t.object === 'trigger' ? t : { ...t, object: now(t.object) },
    ),
  };
}

/** The priority action a step names, or null when it is not legal now. */
export function stepAction(
  d: PriorityDecision,
  step: Pick<PlanStep, 'action' | 'object' | 'ability'>,
): Action | null {
  const { object } = step;
  if (object === null) return null;
  if (step.action === 'playLand') {
    const o = d.options.find((x) => x.kind === 'playLand' && x.object === object);
    return o === undefined ? null : (o as Action);
  }
  if (step.action === 'cast') {
    const casts = d.options.filter((x) => x.kind === 'castSpell' && x.object === object);
    const plain = casts.find((x) => x.kind === 'castSpell' && x.alternative === undefined);
    const o = plain ?? casts[0];
    return o === undefined ? null : (o as Action);
  }
  if (step.action === 'activate') {
    const o = d.options.find(
      (x) =>
        x.kind === 'activate' &&
        x.object === object &&
        (step.ability === null || x.abilityIndex === step.ability),
    );
    return o === undefined ? null : (o as Action);
  }
  return null;
}

function isSpell(o: ObjectView): boolean {
  return o.abilitySource === undefined;
}

/** True when the response's condition holds for `top`, an opponent's spell or ability on the stack. */
export function responseFires(r: PlanResponse, top: ObjectView, view: GameView): boolean {
  const me = view.viewer;
  if (r.textContains !== null) {
    const words = `${top.name} ${top.oracleText}`.toLowerCase();
    if (!words.includes(r.textContains.toLowerCase())) return false;
  }
  if (r.when === 'opponentCastsSpell') return isSpell(top);
  if (r.when === 'opponentTargetsMe') {
    return top.targets.some((t) => t.kind === 'player' && t.seat === me);
  }
  return top.targets.some(
    (t) =>
      t.kind === 'object' &&
      (r.about === null || t.id === r.about) &&
      view.battlefield.some((p) => p.id === t.id && p.controller === me),
  );
}

/** The targets of a decision for the planned ones, or null when the plan's targets do not make a legal answer. */
export function planTargets(
  d: TargetsDecision,
  planned: readonly PlanTarget[],
  trigger: string | null,
): ChosenTarget[] | null {
  if (planned.length === 0) return null;
  if (d.specs.some((s) => s.divide !== undefined || s.keepsDivision === true)) return null;
  const chosen: ChosenTarget[] = [];
  const counts = new Map<string, number>();
  for (const p of planned) {
    const id = p.object === 'trigger' ? trigger : p.object;
    for (const spec of d.specs) {
      if ((counts.get(spec.specId) ?? 0) >= spec.max) continue;
      const legal = spec.legal.find((t) =>
        p.player !== null
          ? t.kind === 'player' && t.seat === p.player
          : t.kind === 'object' && t.id === id,
      );
      if (legal === undefined) continue;
      if (chosen.some((c) => c.specId === spec.specId && sameTarget(c, legal))) continue;
      chosen.push(legal);
      counts.set(spec.specId, (counts.get(spec.specId) ?? 0) + 1);
      break;
    }
  }
  if (d.specs.some((s) => (counts.get(s.specId) ?? 0) < s.min)) return null;
  // CR 601.2h: targets that make the spell cost more than it can be paid for are no legal answer.
  return targetsRefusal(d, chosen) === null ? chosen : null;
}

function sameTarget(a: ChosenTarget, b: ChosenTarget): boolean {
  if (a.kind === 'player' || b.kind === 'player') {
    return a.kind === 'player' && b.kind === 'player' && a.seat === b.seat;
  }
  return a.id === b.id;
}

export function planModes(d: ChooseModesDecision, modes: readonly number[]): Action | null {
  if (modes.length === 0) return null;
  const want = [...modes].sort((a, b) => a - b).join(',');
  const set = d.sets.find((s) => [...s].sort((a, b) => a - b).join(',') === want);
  return set === undefined ? null : { kind: 'chooseModes', modes: set };
}

export function planX(d: ChooseXDecision, x: number | null): Action | null {
  if (x === null || (d.purpose !== 'spell' && d.purpose !== 'ability')) return null;
  if (x < d.min || x > d.max) return null;
  return { kind: 'chooseX', value: x };
}

/** The candidate an attacker of the plan names now (see the module comment). */
function attackerNow(
  d: DeclareAttackersDecision,
  view: GameView,
  id: string,
  cast: ReadonlyMap<string, CastRecord>,
): string | null {
  if (d.candidates.some((c) => c.attacker === id)) return id;
  const record = cast.get(id);
  if (record === undefined) return null;
  const found = d.candidates.find(
    (c) =>
      !record.before.has(c.attacker) &&
      view.battlefield.some((o) => o.id === c.attacker && o.name === record.name),
  );
  return found?.attacker ?? null;
}

/**
 * The declaration a planned attack makes: the planned attackers that can attack what the plan says, plus every
 * creature that must attack (CR 508.1d). Null when the decision has a cost to attack or a limit the follower
 * does not plan for, or when nothing planned is legal while the plan wanted an attack.
 */
export function planAttack(
  d: DeclareAttackersDecision,
  view: GameView,
  step: PlanStep,
  cast: ReadonlyMap<string, CastRecord>,
): Action | null {
  if (
    d.attackCosts !== undefined ||
    d.maxAttackers !== undefined ||
    d.attackLimits !== undefined ||
    d.cantAttackAlone !== undefined
  )
    return null;
  const attacks: { attacker: (typeof d.candidates)[number]['attacker']; target: AttackTarget }[] =
    [];
  for (const a of step.attacks) {
    const id = attackerNow(d, view, a.attacker, cast);
    const candidate = d.candidates.find((c) => c.attacker === id);
    if (candidate === undefined || attacks.some((x) => x.attacker === candidate.attacker)) continue;
    const target = candidate.targets.find((t) =>
      a.permanent !== null
        ? t.kind === 'permanent' && t.object === a.permanent
        : t.kind === 'player' && t.seat === a.player,
    );
    if (target !== undefined) attacks.push({ attacker: candidate.attacker, target });
  }
  if (step.attacks.length > 0 && attacks.length === 0) return null;
  for (const must of d.mustAttack) {
    if (attacks.some((x) => x.attacker === must)) continue;
    const target = d.candidates.find((c) => c.attacker === must)?.targets[0];
    if (target === undefined) return null;
    attacks.push({ attacker: must, target });
  }
  return { kind: 'declareAttackers', attacks };
}

/**
 * The declaration planned blocks make: each planned blocker on the attacker it names (or on the attacker of
 * greatest power it can block, for `biggest`), keeping only attackers that get as many blockers as they need
 * (menace, CR 702.111b). Null when nothing planned is legal or the decision has a cost or a limit.
 */
export function planBlocks(
  d: DeclareBlockersDecision,
  view: GameView,
  blocks: readonly PlanBlock[],
): Action | null {
  if (
    blocks.length === 0 ||
    d.blockCost !== undefined ||
    d.maxBlockers !== undefined ||
    d.cantBlockAlone !== undefined
  )
    return null;
  // Block requirements (CR 509.1c) are left to the executor, which knows them.
  if (
    d.attackers.some(
      (a) => a.mustBeBlocked || a.mustBeBlockedByAll || a.mustBeBlockedBy !== undefined,
    ) ||
    d.candidates.some((c) => c.mustBlock)
  ) {
    return null;
  }
  const power = (id: string) => view.battlefield.find((o) => o.id === id)?.power ?? 0;
  const chosen: { blocker: string; attacker: string }[] = [];
  for (const b of blocks) {
    const candidate = d.candidates.find((c) => c.blocker === b.blocker);
    if (candidate === undefined || chosen.some((c) => c.blocker === b.blocker)) continue;
    const attacker =
      b.attacker === 'biggest'
        ? [...candidate.canBlock].sort((x, y) => power(y) - power(x) || (x < y ? -1 : 1))[0]
        : candidate.canBlock.find((a) => a === b.attacker);
    if (attacker !== undefined) chosen.push({ blocker: b.blocker, attacker });
  }
  const ok = chosen.filter((c) => {
    const need = d.attackers.find((a) => a.attacker === c.attacker);
    const n = chosen.filter((x) => x.attacker === c.attacker).length;
    return need !== undefined && n >= need.minBlockers && n <= (need.maxBlockers ?? n);
  });
  if (ok.length === 0) return null;
  return {
    kind: 'declareBlockers',
    blocks: ok.map((c) => ({
      blocker: c.blocker as ObjectView['id'],
      attacker: c.attacker as ObjectView['id'],
    })),
  };
}
