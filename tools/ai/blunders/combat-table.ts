// The combat table of the proof search (prove.ts): what one blocker does to one attacker, measured by the engine.
//
// A cell is not computed from power and toughness. The combat is played through `applyAction` from the position where
// the blocks are declared, once with nothing blocked and once with this one block, and the cell is the difference: the
// life the defender keeps, whether the attacker is gone, whether the blocker is gone. The attack is already declared
// there and its triggers have resolved, and the block, damage and death triggers of the cell resolve inside it, so
// every trigger and static effect is in the number.
//
// What a table cannot know is how cells add up: two blocks together may do more or less than the two alone (a creature
// that grows when another dies). So the table never proves anything. It says which declarations to try first, and each
// one is then played whole through the engine. A good guess ends a proof after one play-out; a bad one costs a step.

import {
  type Action,
  applyAction,
  type DeclareBlockersDecision,
  type GameState,
  legalActionsForDecision,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';

/** The engine steps a proof may still take; shared by the proofs of one finding. `cut` is set when they ran out. */
export interface Budget {
  steps: number;
  cut?: boolean;
}

export interface Cell {
  /** The life the defender has after the combat with this block, less its life with no block. */
  readonly saved: number;
  readonly attackerGone: boolean;
  readonly blockerGone: boolean;
}

type Block = { blocker: ObjectId; attacker: ObjectId };

/** One engine step, counted; null when the engine refuses or the steps ran out. */
export function step(
  state: GameState,
  seat: SeatId,
  action: Action,
  budget: Budget,
): GameState | null {
  if (budget.steps <= 0) {
    budget.cut = true;
    return null;
  }
  budget.steps -= 1;
  const applied = applyAction(state, seat, action);
  return applied.ok ? applied.state : null;
}

/** The answer of a play-out that only passes: pass at priority, otherwise the first answer the engine takes. */
export function quietStep(state: GameState, budget: Budget): GameState | null {
  const d = state.pending;
  if (d === null) return null;
  if (d.kind === 'priority') return step(state, d.seat, { kind: 'pass' }, budget);
  for (const action of legalActionsForDecision(d)) {
    if (action.kind === 'concede') continue;
    const next = step(state, d.seat, action, budget);
    if (next !== null || budget.cut === true) return next;
  }
  return null;
}

const combatOver = (state: GameState, turn: number): boolean =>
  state.result !== null || state.turn.number !== turn || state.turn.phase !== 'combat';

/** The position at the end of this combat when `blocks` are declared and every player passes; null when it cannot be played. */
export function playCombat(
  state: GameState,
  d: DeclareBlockersDecision,
  blocks: readonly Block[],
  budget: Budget,
): GameState | null {
  const turn = state.turn.number;
  let current = step(state, d.seat, { kind: 'declareBlockers', blocks }, budget);
  for (let i = 0; current !== null && !combatOver(current, turn) && i < 100; i += 1)
    current = quietStep(current, budget);
  return current !== null && combatOver(current, turn) ? current : null;
}

const lifeOf = (state: GameState, seat: SeatId): number =>
  state.seats.find((s) => s.id === seat)?.life ?? 0;

const gone = (state: GameState, id: ObjectId): boolean => state.objects[id]?.zone !== 'battlefield';

/** The cells measured so far in one proof. A cell is measured once, at the first position that asks for it. */
export class CombatTable {
  private readonly cells = new Map<string, Cell | null>();

  /** The cells of every block the decision allows, measured as needed. */
  measure(
    state: GameState,
    d: DeclareBlockersDecision,
    budget: Budget,
  ): { block: Block; cell: Cell }[] {
    const defender = d.defender ?? d.seat;
    let base: GameState | null | undefined;
    const out: { block: Block; cell: Cell }[] = [];
    for (const c of d.candidates) {
      for (const attacker of c.canBlock) {
        const key = `${attacker}|${c.blocker}`;
        let cell = this.cells.get(key);
        if (cell === undefined) {
          base ??= playCombat(state, d, [], budget);
          const block = { blocker: c.blocker, attacker };
          const played = base === null ? null : playCombat(state, d, [block], budget);
          cell =
            base === null || played === null
              ? null
              : {
                  saved: lifeOf(played, defender) - lifeOf(base, defender),
                  attackerGone: gone(played, attacker) && !gone(base, attacker),
                  blockerGone: gone(played, c.blocker) && !gone(base, c.blocker),
                };
          // A cell that could not be played because the steps ran out is asked again by a later proof.
          if (budget.cut !== true) this.cells.set(key, cell);
        }
        if (cell !== null) out.push({ block: { blocker: c.blocker, attacker }, cell });
      }
    }
    return out;
  }

  /** One block for each blocker and each attacker at most, the best cells by `score` first; cells that score 0 or less are left out. */
  private pick(
    cells: readonly { block: Block; cell: Cell }[],
    score: (cell: Cell) => number,
  ): Block[] {
    const blockers = new Set<ObjectId>();
    const attackers = new Set<ObjectId>();
    const blocks: Block[] = [];
    for (const { block, cell } of [...cells].sort((a, b) => score(b.cell) - score(a.cell))) {
      if (score(cell) <= 0 || blockers.has(block.blocker) || attackers.has(block.attacker))
        continue;
      blockers.add(block.blocker);
      attackers.add(block.attacker);
      blocks.push(block);
    }
    return blocks;
  }

  /** The declaration to try first for a defender that wants to keep its life. */
  defence(state: GameState, d: DeclareBlockersDecision, budget: Budget): Action[] {
    const blocks = this.pick(this.measure(state, d, budget), (c) => c.saved);
    return blocks.length === 0 ? [] : [{ kind: 'declareBlockers', blocks }];
  }

  /**
   * The declarations to try for a defender that wants the attacker to be weaker next turn: no block, every block that
   * removes an attacker and keeps the blocker, and every block that removes an attacker.
   */
  kills(state: GameState, d: DeclareBlockersDecision, budget: Budget): Action[] {
    const cells = this.measure(state, d, budget);
    const free = this.pick(cells, (c) => (c.attackerGone && !c.blockerGone ? 1 : 0));
    const any = this.pick(cells, (c) => (c.attackerGone ? (c.blockerGone ? 1 : 2) : 0));
    const lists = [[], free, any];
    const unique = new Map(lists.map((blocks) => [JSON.stringify(blocks), blocks] as const));
    return [...unique.values()].map((blocks) => ({ kind: 'declareBlockers' as const, blocks }));
  }
}
