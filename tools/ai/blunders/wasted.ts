// The third attack detector of the blunder rate: an attacker lost for nothing. The opponent has a block that removes
// the attacker, and the combat then ends exactly as if that creature had stayed home, except that it is gone: no
// damage dealt by it, no blocker lost or weakened, no card, life or permanent gained from its attack or its death.
// Both combats are played through the engine and compared, so a trigger that pays for the attack ("when this dies,
// create a Treasure") shows as a difference and the attack is not called wasted. The agent answers its own decisions
// in the combat it lost the creature in, so a trick it casts after the block counts too.
//
// One more condition makes the loss certain and not only possible: the blockers that remove the attacker can block
// nothing else that attacks, so the opponent gives up nothing by using them. When they could have blocked another
// attacker the opponent has to choose, and the finding is 'offered': counted apart, not as a blunder.
//
// The scope is the one of every proof here (prove.ts): the board as it stands, the opponent casts nothing. Only a
// game with one opponent left is judged.

import {
  type Action,
  type DeclareBlockersDecision,
  type GameState,
  getView,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, playCombat, quietStep, step } from './combat-table.ts';
import { DEFAULT_STEPS, type Decide } from './detectors.ts';

export interface WasteFinding {
  /**
   * no-attack: nothing attacked beyond what must. none: no attacker can be removed for nothing. offered: one can, by
   * blockers that could also block another attacker. wasted: one can, by blockers with nothing else to block.
   */
  readonly kind: 'no-attack' | 'none' | 'offered' | 'wasted' | 'undecided';
  /** For 'wasted' and 'offered': the attackers, each with the blockers that remove it. */
  readonly lost?: readonly {
    readonly attacker: ObjectId;
    readonly blockers: readonly ObjectId[];
  }[];
}

type Attacks = Extract<Action, { kind: 'declareAttackers' }>['attacks'];

const combatOver = (state: GameState, turn: number): boolean =>
  state.result !== null || state.turn.number !== turn || state.turn.phase !== 'combat';

const gone = (state: GameState, id: ObjectId): boolean => state.objects[id]?.zone !== 'battlefield';

/** Everything a combat can change for either player, without the creature `without`. */
function fingerprint(state: GameState, viewer: SeatId, without: ObjectId): string {
  // The library and the exile zone too: a trigger that exiles the top card ("you may play it") is not nothing.
  const seats = state.seats.map(
    (s) => `${s.id}:${s.life}:${s.poison}:${s.hand.length}:${s.library.length}`,
  );
  const permanents = getView(state, viewer)
    .battlefield.filter((o) => o.id !== without)
    .map(
      (o) =>
        `${o.id}|${o.controller}|${o.power}/${o.toughness}|${o.tapped}|${JSON.stringify(o.counters)}`,
    )
    .sort();
  return JSON.stringify([state.result, seats, permanents, state.exile.length]);
}

/** After a declaration of attackers: every player passes up to the declaration of blockers of another seat, or to the end of combat. */
function toBlocks(from: GameState | null, seat: SeatId, budget: Budget): GameState | null {
  if (from === null) return null;
  const turn = from.turn.number;
  let state: GameState | null = from;
  for (let i = 0; state !== null && i < 100; i += 1) {
    if (combatOver(state, turn)) return state;
    if (state.pending?.kind === 'declareBlockers' && state.pending.seat !== seat) return state;
    state = quietStep(state, budget);
  }
  return null;
}

/** The end of the combat in which `attacks` attack and nothing blocks. */
function unblocked(
  state: GameState,
  seat: SeatId,
  attacks: Attacks,
  budget: Budget,
): GameState | null {
  const at = toBlocks(
    step(state, seat, { kind: 'declareAttackers', attacks }, budget),
    seat,
    budget,
  );
  const d = at?.pending;
  if (at === null || d?.kind !== 'declareBlockers') return at;
  return playCombat(at, d, [], budget);
}

/** The end of the combat after `blocks`, the agent answering its own decisions and every other seat passing. */
async function withAgent(
  state: GameState,
  d: DeclareBlockersDecision,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
  seat: SeatId,
  decide: Decide,
  budget: Budget,
): Promise<GameState | null> {
  const turn = state.turn.number;
  let current = step(state, d.seat, { kind: 'declareBlockers', blocks }, budget);
  for (let i = 0; current !== null && !combatOver(current, turn) && i < 100; i += 1) {
    current =
      current.pending?.seat === seat
        ? step(current, seat, await decide(current, seat), budget)
        : quietStep(current, budget);
  }
  return current !== null && combatOver(current, turn) ? current : null;
}

/** The groups of `size` items of `items` (size 1 or 2). */
const groups = <T>(items: readonly T[], size: number): T[][] =>
  size === 1
    ? items.map((x) => [x])
    : items.flatMap((x, i) => items.slice(i + 1).map((y) => [x, y]));

export async function wastedAttack(
  state: GameState,
  seat: SeatId,
  action: Action,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<WasteFinding> {
  const asked = state.pending;
  if (
    asked?.kind !== 'declareAttackers' ||
    asked.seat !== seat ||
    action.kind !== 'declareAttackers'
  )
    throw new Error(`seat ${seat} is not declaring its attackers`);
  const free = action.attacks.filter((a) => !asked.mustAttack.includes(a.attacker));
  if (free.length === 0) return { kind: 'no-attack' };
  if (state.seats.filter((s) => s.id !== seat && !s.hasLost).length !== 1)
    return { kind: 'undecided' };

  const budget: Budget = { steps };
  const at = toBlocks(step(state, seat, action, budget), seat, budget);
  const d = at?.pending;
  if (at === null) return { kind: 'undecided' };
  if (d?.kind !== 'declareBlockers') return { kind: 'none' };

  const wasted: { attacker: ObjectId; blockers: ObjectId[] }[] = [];
  const offered: { attacker: ObjectId; blockers: ObjectId[] }[] = [];
  for (const { attacker } of free) {
    const able = d.candidates.filter((c) => c.canBlock.includes(attacker));
    const need = d.attackers.find((a) => a.attacker === attacker)?.minBlockers ?? 1;
    if (able.length < need || need > 2) continue;
    const home = unblocked(
      state,
      seat,
      action.attacks.filter((a) => a.attacker !== attacker),
      budget,
    );
    if (home === null) continue;
    const reference = fingerprint(home, seat, attacker);
    const forNothing = (end: GameState | null): boolean =>
      end !== null && gone(end, attacker) && fingerprint(end, seat, attacker) === reference;
    let found: { blockers: ObjectId[]; idle: boolean } | null = null;
    for (const group of groups(able, need)) {
      const blocks = group.map((c) => ({ blocker: c.blocker, attacker }));
      // First with the agent passing, which costs no decision of it; then with what it really does after the block.
      if (!forNothing(playCombat(at, d, blocks, budget))) continue;
      if (!forNothing(await withAgent(at, d, blocks, seat, decide, budget))) continue;
      const idle = group.every((c) => c.canBlock.every((other) => other === attacker));
      if (found === null || idle) found = { blockers: group.map((c) => c.blocker), idle };
      if (idle) break;
    }
    if (found !== null)
      (found.idle ? wasted : offered).push({ attacker, blockers: found.blockers });
  }
  if (wasted.length > 0) return { kind: 'wasted', lost: wasted };
  if (budget.cut === true) return { kind: 'undecided' };
  return offered.length > 0 ? { kind: 'offered', lost: offered } : { kind: 'none' };
}
