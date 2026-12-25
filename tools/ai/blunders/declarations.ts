// The attack and block declarations the proof search tries (tools/ai/blunders/prove.ts). The engine's own legal-action
// list holds only a few common declarations ("any legal subset is accepted"), so a proof that must hold against every
// block cannot use it. Here every combination is built, the engine refuses the illegal ones when they are applied, and
// `complete` says whether the list really is every declaration: a proof that needed all of them and did not get them
// answers 'unknown'.
//
// The order only decides how soon a proof ends. Attacks come with the most attackers first; blocks come with every
// creature blocking, the strongest attackers first.

import {
  type Action,
  type AttackTarget,
  type DeclareAttackersDecision,
  type DeclareBlockersDecision,
  type GameState,
  getView,
  type ObjectId,
} from '@commander-arena/engine';

export interface Options {
  readonly actions: Iterable<Action>;
  /** How many declarations there are before the engine refuses any (capped a little above `MAX_DECLARATIONS`). */
  readonly count?: number;
  /** False when some legal answer may be missing from `actions`. */
  readonly complete: boolean;
}

/** The most declarations of one decision that are tried. */
export const MAX_DECLARATIONS = 20_000;

/** Every way to take one choice from each list, the first choices first, `limit` at most. */
function* products<T>(lists: readonly (readonly T[])[], limit: number): Generator<T[]> {
  let made = 0;
  const chosen: T[] = [];
  function* walk(i: number): Generator<T[]> {
    if (made >= limit) return;
    if (i === lists.length) {
      made += 1;
      yield [...chosen];
      return;
    }
    for (const choice of lists[i] ?? []) {
      chosen.push(choice);
      yield* walk(i + 1);
      chosen.pop();
    }
  }
  yield* walk(0);
}

const sizeOf = (lists: readonly (readonly unknown[])[]): number =>
  lists.reduce((n, l) => (n > MAX_DECLARATIONS ? n : n * l.length), 1);

/** Players before permanents: a proof is about a player's life. */
const playersFirst = (targets: readonly AttackTarget[]): AttackTarget[] => [
  ...targets.filter((t) => t.kind === 'player'),
  ...targets.filter((t) => t.kind !== 'player'),
];

/** Every declaration of attackers: each candidate attacks one of its targets or stays home (CR 508.1). */
export function attackDeclarations(d: DeclareAttackersDecision): Options {
  const lists = d.candidates.map((c) => [...playersFirst(c.targets), null]);
  const actions = function* (): Generator<Action> {
    for (const choice of products(lists, MAX_DECLARATIONS)) {
      const attacks: { attacker: ObjectId; target: AttackTarget }[] = [];
      for (const [i, target] of choice.entries()) {
        const attacker = d.candidates[i]?.attacker;
        if (target !== null && attacker !== undefined) attacks.push({ attacker, target });
      }
      yield { kind: 'declareAttackers', attacks };
    }
  };
  return { actions: actions(), complete: sizeOf(lists) <= MAX_DECLARATIONS };
}

/**
 * Every declaration of blockers: each candidate blocks one attacker it can block or does not block (CR 509.1). A
 * creature that may block several attackers (CR 509.1a) is tried with one only, so the list is then not complete.
 */
export function blockDeclarations(state: GameState, d: DeclareBlockersDecision): Options {
  const view = getView(state, d.seat);
  const power = new Map(view.battlefield.map((o) => [o.id, o.power ?? 0] as const));
  const strongestFirst = (ids: readonly ObjectId[]) =>
    [...ids].sort((a, b) => (power.get(b) ?? 0) - (power.get(a) ?? 0));
  const lists = d.candidates.map((c) => [...strongestFirst(c.canBlock), null]);
  const min = new Map(d.attackers.map((a) => [a.attacker, a.minBlockers] as const));
  const max = new Map(d.attackers.map((a) => [a.attacker, a.maxBlockers] as const));
  const actions = function* (): Generator<Action> {
    for (const choice of products(lists, MAX_DECLARATIONS)) {
      const blocks: { blocker: ObjectId; attacker: ObjectId }[] = [];
      const count = new Map<ObjectId, number>();
      for (const [i, attacker] of choice.entries()) {
        const blocker = d.candidates[i]?.blocker;
        if (attacker === null || blocker === undefined) continue;
        blocks.push({ blocker, attacker });
        count.set(attacker, (count.get(attacker) ?? 0) + 1);
      }
      // CR 702.111b (Menace) and CR 509.1b: a count the engine would refuse is not worth an engine step.
      const legal = [...count].every(
        ([attacker, n]) => n >= (min.get(attacker) ?? 1) && n <= (max.get(attacker) ?? n),
      );
      if (legal) yield { kind: 'declareBlockers', blocks };
    }
  };
  const several = d.candidates.some((c) => (c.maxBlocks ?? 1) > 1);
  const count = sizeOf(lists);
  return { actions: actions(), count, complete: !several && count <= MAX_DECLARATIONS };
}
