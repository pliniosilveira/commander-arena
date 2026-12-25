// The second play detector of the blunder rate: a play that was wasted. `self-harm.ts` looks at the position right
// after the play; this one looks at the end of the turn, where damage has worn off and "until end of turn" is over.
//
// Two lines are played through the engine from the position of the play, to the start of the next turn:
//   with:    the agent makes its play and then plays the rest of the turn as it decides;
//   without: the agent makes the same later decisions, the play left out; where one no longer fits (an attack
//            with a creature the play had lost), it passes or attacks with nothing.
// The play is 'wasted' when the two end positions are the same except for what the play cost the agent (a card, a permanent, life). Examples: damage on
// a creature it does not kill, a fight that only loses the agent's creature, a pump spell on a creature that stays
// home.
//
// It errs one way only. The other seats pass at priority. Their blocks are tried: first no block, then single
// blocks, one blocker of each kind and, of the blockers with no abilities, only those no other one beats in both
// power and toughness (the worst case for the attacker). One block that tells the two lines apart shows the play
// counted, and it is 'fine'. When none does, every declaration is tried if the board is small, and only then is the
// play 'wasted'; on a larger board it is 'undecided'. Any other real choice of another seat (an optional trigger) is
// 'undecided' as well. When the line without the
// play cannot be played to the end of the turn, it is 'undecided' too. Any difference between the two
// end positions that is not a plain loss of the agent counts as an effect. Which target would have been BEST is a
// judgment and is not made here: a spell that does something lasting to a poor target is not found.

import {
  type Action,
  type DeclareBlockersDecision,
  type GameState,
  getView,
  legalActionsForDecision,
  type ObjectId,
  type ObjectView,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, quietStep, step } from './combat-table.ts';
import { blockDeclarations } from './declarations.ts';
import { DEFAULT_STEPS, type Decide } from './detectors.ts';
import { SMALL } from './prove.ts';
import { type HarmFinding, isMana, onlyCost } from './self-harm.ts';

/** The answers of the agent in the rest of one turn before the detector gives up. */
const MAX_TURN_ACTIONS = 300;

type Block = { readonly blocker: ObjectId; readonly attacker: ObjectId };
type Found = HarmFinding & { readonly played: Action | null };

const over = (state: GameState, turn: number): boolean =>
  state.result !== null || state.turn.number !== turn;

/** A creature as a blocker or attacker of its kind: two with the same text here fight the same way. */
const kindOf = (o: ObjectView): string => JSON.stringify({ ...o, id: '', timestamp: 0 });

const plain = (o: ObjectView): boolean => o.oracleText === '' && o.keywords.length === 0;
const toughnessLeft = (o: ObjectView): number => (o.toughness ?? 0) - o.damage;

/**
 * The creatures worth trying out of `creatures`: one of each kind, and of those with no abilities only the ones no
 * other such creature matches or beats in both power and toughness.
 */
export function worthTrying(creatures: readonly ObjectView[]): ObjectView[] {
  const kinds = new Map<string, ObjectView>();
  for (const o of creatures) if (!kinds.has(kindOf(o))) kinds.set(kindOf(o), o);
  const distinct = [...kinds.values()];
  const beaten = (o: ObjectView): boolean =>
    distinct.some(
      (other) =>
        other !== o &&
        plain(other) &&
        (other.power ?? 0) >= (o.power ?? 0) &&
        toughnessLeft(other) >= toughnessLeft(o) &&
        ((other.power ?? 0) > (o.power ?? 0) || toughnessLeft(other) > toughnessLeft(o)),
    );
  return distinct.filter((o) => !plain(o) || !beaten(o));
}

/** The single blocks to try at `d`: each kind of attacker, with each blocker worth trying that can block it. */
function singleBlocks(state: GameState, d: DeclareBlockersDecision): Block[] {
  const view = getView(state, d.seat);
  const seen = (id: ObjectId) => view.battlefield.find((o) => o.id === id);
  const attackers = worthTryingAll(d.attackers.flatMap((a) => seen(a.attacker) ?? []));
  const blocks: Block[] = [];
  for (const attacker of attackers) {
    const able = d.candidates
      .filter((c) => c.canBlock.includes(attacker.id))
      .flatMap((c) => seen(c.blocker) ?? []);
    for (const blocker of worthTrying(able))
      blocks.push({ blocker: blocker.id, attacker: attacker.id });
  }
  return blocks;
}

/** One attacker of each kind: an attacker's size does not make another one's block pointless, so none is dropped for size. */
function worthTryingAll(creatures: readonly ObjectView[]): ObjectView[] {
  const kinds = new Map<string, ObjectView>();
  for (const o of creatures) if (!kinds.has(kindOf(o))) kinds.set(kindOf(o), o);
  return [...kinds.values()];
}

/** A block decision of another seat that is a real choice. */
interface BlockAt {
  readonly state: GameState;
  readonly d: DeclareBlockersDecision;
}

/**
 * Another seat's decision. It passes at priority and takes the only answer of a forced decision. Its first block
 * decision of the turn is answered with `blocks` and reported through `seen`; null when it has any other choice, or
 * the engine refuses the block.
 */
function otherSeat(
  state: GameState,
  budget: Budget,
  blocks: readonly Block[],
  seen: { at?: BlockAt },
): GameState | null {
  const d = state.pending;
  if (d === null) return null;
  if (d.kind === 'declareBlockers') {
    if (seen.at !== undefined) return null;
    seen.at = { state, d };
    return step(state, d.seat, { kind: 'declareBlockers', blocks: [...blocks] }, budget);
  }
  if (d.kind !== 'priority') {
    const answers = legalActionsForDecision(d).filter((a) => a.kind !== 'concede');
    if (answers.length > 1) return null;
  }
  return quietStep(state, budget);
}

/**
 * Judges what the agent does at a priority decision of `seat` with an empty stack: 'self-harm' when the play only cost
 * something as soon as it resolved, 'wasted' when the turn ended the same without it.
 */
export async function wastedPlay(
  state: GameState,
  seat: SeatId,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<Found> {
  const start = state.pending;
  if (start?.kind !== 'priority' || start.seat !== seat || state.stack.length > 0)
    throw new Error(`seat ${seat} is not at priority with an empty stack`);
  const budget: Budget = { steps };
  const turn = state.turn.number;
  const undecided = (played: Action | null): Found => ({ kind: 'undecided', played });

  // With the play and no block: the agent's own line to the end of the turn. `all` is everything it answered,
  // `later` what it did once the play had resolved.
  const all: Action[] = [];
  const later: Action[] = [];
  const seen: { at?: BlockAt } = {};
  let played: Action | null = null;
  let resolved = false;
  let withPlay: GameState = state;
  for (let i = 0; !over(withPlay, turn); i += 1) {
    if (i >= MAX_TURN_ACTIONS) return undecided(played);
    const d = withPlay.pending;
    if (d === null) return undecided(played);
    let next: GameState | null;
    if (d.seat !== seat) {
      next = otherSeat(withPlay, budget, [], seen);
    } else {
      const idle = d.kind === 'priority' && withPlay.stack.length === 0;
      if (idle && played !== null && !resolved) {
        resolved = true;
        const lost = onlyCost(state, withPlay, seat);
        if (lost !== null) return { kind: 'self-harm', lost, played };
      }
      const action = await decide(withPlay, seat);
      if (played === null) {
        if (idle && action.kind === 'pass') return { kind: 'pass', played: null };
        if (d.kind === 'priority' && action.kind !== 'pass' && !isMana(action)) played = action;
      }
      all.push(action);
      if (resolved) later.push(action);
      next = step(withPlay, seat, action, budget);
    }
    if (next === null) return undecided(played);
    withPlay = next;
  }
  if (played === null) return undecided(null);
  // A play that ends the game, or the turn, is not compared.
  if (withPlay.result !== null || !resolved) return { kind: 'fine', played };
  const done = played;

  /** The line with the play when the opponent blocks with `blocks`: the agent's recorded answers, then its own. */
  const lineWith = async (blocks: readonly Block[]): Promise<GameState | null> => {
    let at: GameState = state;
    let used = 0;
    let recorded = true;
    const once: { at?: BlockAt } = {};
    for (let i = 0; !over(at, turn); i += 1) {
      const d = at.pending;
      if (d === null || i >= MAX_TURN_ACTIONS) return null;
      let next: GameState | null;
      if (d.seat !== seat) {
        next = otherSeat(at, budget, blocks, once);
      } else {
        const answer = recorded ? all[used] : undefined;
        next = answer === undefined ? null : step(at, seat, answer, budget);
        if (next !== null) used += 1;
        else if (budget.cut === true) return null;
        else {
          // After a block the agent is asked other things than it was: from here it answers anew.
          recorded = false;
          next = step(at, seat, await decide(at, seat), budget);
        }
      }
      if (next === null) return null;
      at = next;
    }
    return at.result === null ? at : null;
  };

  /**
   * The line without the play when the opponent blocks with `blocks`. Any legal line of the agent will do here (it
   * only has to end no worse), so where a recorded decision does not fit, the agent stays quiet instead.
   */
  const lineWithout = (blocks: readonly Block[]): GameState | null => {
    let at: GameState = state;
    let used = 0;
    const once: { at?: BlockAt } = {};
    for (let i = 0; !over(at, turn); i += 1) {
      const d = at.pending;
      if (d === null || i >= MAX_TURN_ACTIONS) return null;
      let next: GameState | null;
      if (d.seat !== seat) {
        next = otherSeat(at, budget, blocks, once);
      } else {
        const answer = later[used];
        next = answer === undefined ? null : step(at, seat, answer, budget);
        if (next !== null) used += 1;
        else if (budget.cut === true) return null;
        else if (d.kind === 'priority') next = step(at, seat, { kind: 'pass' }, budget);
        else if (d.kind === 'declareAttackers')
          next = step(at, seat, { kind: 'declareAttackers', attacks: [] }, budget);
      }
      if (next === null) return null;
      at = next;
    }
    return at.result === null ? at : null;
  };

  /** What the play cost when the two lines end the same under `blocks`; null when they differ; 'unknown' when a line fails. */
  const compare = async (blocks: readonly Block[]): Promise<string[] | null | 'unknown'> => {
    const withIt = blocks.length === 0 ? withPlay : await lineWith(blocks);
    const withoutIt = lineWithout(blocks);
    if (withIt === null || withoutIt === null) return 'unknown';
    return onlyCost(withoutIt, withIt, seat);
  };

  const unblocked = await compare([]);
  if (unblocked === 'unknown') return undecided(done);
  if (unblocked === null) return { kind: 'fine', played: done };
  if (seen.at === undefined) return { kind: 'wasted', lost: unblocked, played: done };

  // The opponent may block. One block that tells the lines apart is enough to show the play counted.
  let complete = true;
  for (const block of singleBlocks(seen.at.state, seen.at.d)) {
    const found = await compare([block]);
    if (found === null) return { kind: 'fine', played: done };
    if (found === 'unknown') complete = false;
  }
  // No single block does: the play is wasted only when no declaration at all does, which a small board can show.
  const every = blockDeclarations(seen.at.state, seen.at.d);
  if (!complete || !every.complete || (every.count ?? SMALL + 1) > SMALL) return undecided(done);
  for (const action of every.actions) {
    if (action.kind !== 'declareBlockers' || action.blocks.length < 2) continue;
    const found = await compare(action.blocks);
    if (found === null) return { kind: 'fine', played: done };
    if (found === 'unknown') return undecided(done);
  }
  return { kind: 'wasted', lost: unblocked, played: done };
}
