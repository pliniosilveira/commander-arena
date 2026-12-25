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
// play 'wasted'; on a larger board it is 'undecided'. Any other real choice of another seat (an optional trigger,
// where its commander goes) is tried each way as well, the same question answered the same way in both lines. When the line without the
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

/** What the other seats were asked in one line, and what stopped it. */
interface Others {
  at?: BlockAt;
  why?: string;
  /** Their real choices other than the block, in order: the kind of decision and how many answers it had. */
  readonly asked: { kind: string; answers: number }[];
}

const others = (): Others => ({ asked: [] });

/**
 * Another seat's decision. It passes at priority. Its first block decision of the turn is answered with `blocks`.
 * Its n-th other choice is answered with the answer `script[n]` of the engine's list (the first when the script is
 * shorter). Null when the engine refuses, with the reason in `log.why`.
 */
function otherSeat(
  state: GameState,
  budget: Budget,
  blocks: readonly Block[],
  script: readonly number[],
  log: Others,
): GameState | null {
  const d = state.pending;
  if (d === null) return null;
  const because = (why: string, next: GameState | null): GameState | null => {
    if (next === null) log.why = budget.cut === true ? 'the step limit' : why;
    return next;
  };
  if (d.kind === 'priority') return because('a pass the engine refuses', quietStep(state, budget));
  if (d.kind === 'declareBlockers') {
    if (log.at !== undefined) return because('a second block decision in the turn', null);
    log.at = { state, d };
    return because(
      'a block the engine refuses',
      step(state, d.seat, { kind: 'declareBlockers', blocks: [...blocks] }, budget),
    );
  }
  const answers = legalActionsForDecision(d).filter((a) => a.kind !== 'concede');
  if (answers.length <= 1) {
    return because(`an opponent's ${d.kind} decision with no answer`, quietStep(state, budget));
  }
  const pick = Math.min(script[log.asked.length] ?? 0, answers.length - 1);
  log.asked.push({ kind: d.kind, answers: answers.length });
  const answer = answers[pick];
  return because(
    `an opponent's ${d.kind} answer the engine refuses`,
    answer === undefined ? null : step(state, d.seat, answer, budget),
  );
}

/** The scripts over `asked`: every way to answer each choice, or null when there are more than `limit`. */
function scriptsOf(asked: Others['asked'], limit: number): number[][] | null {
  let all: number[][] = [[]];
  for (const choice of asked) {
    all = all.flatMap((s) => Array.from({ length: choice.answers }, (_, k) => [...s, k]));
    if (all.length > limit) return null;
  }
  return all;
}

/** The most ways the other seats' choices are tried in. */
const MAX_SCRIPTS = 16;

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
  const undecided = (played: Action | null, why: string): Found => ({
    kind: 'undecided',
    played,
    why: budget.cut === true ? 'the step limit' : why,
  });

  // With the play and no block: the agent's own line to the end of the turn. `all` is everything it answered,
  // `later` what it did once the play had resolved.
  const all: Action[] = [];
  const later: Action[] = [];
  const seen = others();
  let played: Action | null = null;
  let resolved = false;
  let withPlay: GameState = state;
  for (let i = 0; !over(withPlay, turn); i += 1) {
    if (i >= MAX_TURN_ACTIONS) return undecided(played, 'a turn too long to follow');
    const d = withPlay.pending;
    if (d === null) return undecided(played, 'no decision pending');
    let next: GameState | null;
    if (d.seat !== seat) {
      next = otherSeat(withPlay, budget, [], [], seen);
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
    if (next === null)
      return undecided(played, seen.why ?? 'an answer of the agent the engine refuses');
    withPlay = next;
  }
  if (played === null) return undecided(null, 'the turn ended before a play');
  // A play that ends the game, or the turn, is not compared.
  if (withPlay.result !== null || !resolved) return { kind: 'fine', played };
  const done = played;

  /** The line with the play when the opponent blocks with `blocks`: the agent's recorded answers, then its own. */
  let lineWhy = '';
  const lineWith = async (
    blocks: readonly Block[],
    script: readonly number[],
  ): Promise<GameState | null> => {
    let at: GameState = state;
    let used = 0;
    let recorded = true;
    const once = others();
    for (let i = 0; !over(at, turn); i += 1) {
      const d = at.pending;
      if (d === null || i >= MAX_TURN_ACTIONS) return null;
      let next: GameState | null;
      if (d.seat !== seat) {
        next = otherSeat(at, budget, blocks, script, once);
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
      if (next === null) {
        lineWhy = once.why ?? 'with the play: an answer the engine refuses';
        return null;
      }
      at = next;
    }
    if (at.result !== null) lineWhy = 'with the play: the game ends';
    return at.result === null ? at : null;
  };

  /**
   * The line without the play when the opponent blocks with `blocks`. Any legal line of the agent will do here (it
   * only has to end no worse), so where a recorded decision does not fit, the agent stays quiet instead: it passes,
   * attacks with nothing, and takes the first answer of any other decision.
   */
  const lineWithout = (
    blocks: readonly Block[],
    script: readonly number[],
    once: Others = others(),
  ): GameState | null => {
    let at: GameState = state;
    let used = 0;
    for (let i = 0; !over(at, turn); i += 1) {
      const d = at.pending;
      if (d === null || i >= MAX_TURN_ACTIONS) return null;
      let next: GameState | null;
      if (d.seat !== seat) {
        next = otherSeat(at, budget, blocks, script, once);
      } else {
        const answer = later[used];
        next = answer === undefined ? null : step(at, seat, answer, budget);
        if (next !== null) used += 1;
        else if (budget.cut === true) return null;
        else if (d.kind === 'priority') next = step(at, seat, { kind: 'pass' }, budget);
        else if (d.kind === 'declareAttackers')
          next = step(at, seat, { kind: 'declareAttackers', attacks: [] }, budget);
        // Anything else it is asked only here (a discard at the end of the turn): the first answer the engine takes.
        else next = quietStep(at, budget);
      }
      if (next === null) {
        lineWhy = once.why ?? 'without the play: an answer the engine refuses';
        return null;
      }
      at = next;
    }
    if (at.result !== null) lineWhy = 'without the play: the game ends';
    return at.result === null ? at : null;
  };

  /** What the play cost when the two lines end the same under `blocks` and `script`; null when they differ; 'unknown' when a line fails. */
  const compare = async (
    blocks: readonly Block[],
    script: readonly number[],
  ): Promise<string[] | null | 'unknown'> => {
    const base = blocks.length === 0 && script.every((k) => k === 0);
    const withIt = base ? withPlay : await lineWith(blocks, script);
    const withoutIt = lineWithout(blocks, script);
    if (withIt === null || withoutIt === null) return 'unknown';
    return onlyCost(withoutIt, withIt, seat);
  };

  // The other seats answer their choices the first way and do not block.
  const quiet = others();
  const quietEnd = lineWithout([], [], quiet);
  if (quietEnd === null) return undecided(done, lineWhy);
  const unblocked = onlyCost(quietEnd, withPlay, seat);
  if (unblocked === null) return { kind: 'fine', played: done };
  if (seen.at === undefined && seen.asked.length === 0 && quiet.asked.length === 0)
    return { kind: 'wasted', lost: unblocked, played: done };

  // The other seats have choices. One way of answering and blocking that tells the lines apart is enough to show
  // the play counted.
  const scripts = scriptsOf(seen.asked, MAX_SCRIPTS);
  const singles = seen.at === undefined ? [] : singleBlocks(seen.at.state, seen.at.d);
  let failed = '';
  for (const script of scripts ?? [[]]) {
    for (const blocks of [[], ...singles.map((b) => [b])]) {
      if (blocks.length === 0 && script.every((k) => k === 0)) continue;
      const found = await compare(blocks, script);
      if (found === null) return { kind: 'fine', played: done };
      if (found === 'unknown') failed = lineWhy;
    }
  }
  // None does: the play is wasted only when no way at all does, which few choices and a small board can show. The
  // same question is given the same answer in both lines, so the lines must ask the same questions.
  if (failed !== '') return undecided(done, failed);
  if (scripts === null) return undecided(done, 'too many choices of the opponents to try them all');
  if (JSON.stringify(seen.asked) !== JSON.stringify(quiet.asked))
    return undecided(
      done,
      'an opponent has a choice in one line only, and no answer makes the play count',
    );
  if (seen.at !== undefined) {
    const every = blockDeclarations(seen.at.state, seen.at.d);
    if (!every.complete || (every.count ?? SMALL + 1) * scripts.length > SMALL)
      return undecided(done, 'no single block counts, and the board is too large to try them all');
    for (const script of scripts) {
      for (const action of blockDeclarations(seen.at.state, seen.at.d).actions) {
        if (action.kind !== 'declareBlockers' || action.blocks.length < 2) continue;
        const found = await compare(action.blocks, script);
        if (found === null) return { kind: 'fine', played: done };
        if (found === 'unknown') return undecided(done, `a block of several: ${lineWhy}`);
      }
    }
  }
  return { kind: 'wasted', lost: unblocked, played: done };
}
