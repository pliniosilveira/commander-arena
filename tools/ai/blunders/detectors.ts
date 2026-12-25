// The attack detectors of the blunder rate (tools/ai/blunder-rate.ts). Each takes a position where a seat declares its
// attackers and the declaration an agent gave there, and says whether that declaration is a provable mistake. The proof
// is a search through the engine (prove.ts): no agent, no evaluator and no estimate of combat judges the move, so an
// agent's own blind spots cannot hide its mistakes. The scope of every proof is combat on the board as it stands: no
// spell or ability by anyone (prove.ts says why).
//
// Both detectors are sound and not complete: 'missed' and 'suicidal' are proven, and a mistake outside the scope (a win
// that needs a spell first, a loss to a trick) is not found. 'undecided' means the search was cut; it is never counted
// as a blunder or as clean.

import {
  type Action,
  type DeclareAttackersDecision,
  type GameState,
  legalActionsForDecision,
  type PriorityDecision,
  type SeatId,
} from '@commander-arena/engine';
import { CombatTable } from './combat-table.ts';
import { after, type Budget, type Claim, prove, type Step, type Verdict } from './prove.ts';

/** Engine steps one proof may take. A step costs from a third of a millisecond to a few on a full board. */
export const DEFAULT_STEPS = 20_000;

/** The agent under test, asked for one decision of `seat` on the real state (the caller builds its view). */
export type Decide = (state: GameState, seat: SeatId) => Promise<Action>;

export interface LethalFinding {
  /**
   * none: no attack is proven to win this turn. taken: the declaration wins against every block. missed: an attack
   * wins against every block and the declaration does not. undecided: a search was cut.
   */
  readonly kind: 'none' | 'taken' | 'missed' | 'undecided';
  /** For 'missed': the attack that wins. */
  readonly winning?: Action;
}

export interface SuicideFinding {
  /**
   * no-attack: nothing attacked beyond what must. safe: the opponents have no forced kill before the seat's next turn,
   * whatever they block. no-kill-found: the same for the blocks that were tried, on a board with too many blocks to
   * try them all (prove.ts, `SMALL`). doomed: they have one even when the seat stays home. saved-later: they had one after combat, and what the agent did
   * in the rest of its turn stopped it. suicidal: they have one after the agent's whole turn, and staying home was safe.
   */
  readonly kind:
    | 'no-attack'
    | 'safe'
    | 'no-kill-found'
    | 'doomed'
    | 'saved-later'
    | 'suicidal'
    | 'undecided';
  /** For 'suicidal': the opponents' line that kills. */
  readonly line?: readonly Step[];
}

/** The decisions a seat may answer in the rest of one turn before the detector gives up. */
const MAX_TURN_ACTIONS = 300;

const lost = (state: GameState, seat: SeatId): boolean =>
  state.seats.find((s) => s.id === seat)?.hasLost === true;

/** An ability of a permanent that is not a mana ability (CR 602): every player can see that it may be activated. */
const hasAbility = (d: PriorityDecision): boolean => d.options.some((o) => o.kind === 'activate');

/** "`seat` wins the game in this combat." An opponent with an ability to activate may stop it: not proven then. */
function winClaim(seat: SeatId, turn: number): Claim {
  return {
    provers: new Set([seat]),
    couldAnswer: hasAbility,
    settled: (s) => {
      if (s.result !== null) return s.result.kind === 'win' && s.result.winner === seat;
      return s.turn.number !== turn || s.turn.phase !== 'combat' ? false : undefined;
    },
  };
}

/**
 * "`seat` loses the game before its next turn begins." With `strict`, the seat having an ability to activate or a
 * spell to cast leaves it not proven: the agent knows its own hand, and may have attacked because of what it holds.
 */
function deathClaim(state: GameState, seat: SeatId, strict: boolean): Claim {
  const turn = state.turn.number;
  return {
    provers: new Set(state.seats.map((s) => s.id).filter((id) => id !== seat)),
    ...(strict
      ? {
          couldAnswer: (d: PriorityDecision) =>
            hasAbility(d) || d.options.some((o) => o.kind === 'castSpell'),
        }
      : {}),
    settled: (s) => {
      if (lost(s, seat)) return true;
      if (s.result !== null) return s.result.kind === 'win' && s.result.winner !== seat;
      return s.turn.number > turn && s.turn.activeSeat === seat ? false : undefined;
    },
  };
}

function attackDecision(state: GameState, seat: SeatId): DeclareAttackersDecision {
  const d = state.pending;
  if (d?.kind !== 'declareAttackers' || d.seat !== seat || d.attackingPlayer !== undefined)
    throw new Error(`seat ${seat} is not declaring its own attackers`);
  return d;
}

/** Every candidate at one opponent, for each opponent still in the game: the attacks most likely to win. */
function allIn(
  state: GameState,
  d: DeclareAttackersDecision,
): Extract<Action, { kind: 'declareAttackers' }>[] {
  const foes = state.seats.filter((s) => s.id !== d.seat && !s.hasLost).map((s) => s.id);
  return foes.map((foe) => ({
    kind: 'declareAttackers' as const,
    attacks: d.candidates.flatMap((c) => {
      const target = c.targets.find((t) => t.kind === 'player' && t.seat === foe);
      return target === undefined ? [] : [{ attacker: c.attacker, target }];
    }),
  }));
}

/**
 * Did the declaration miss a win? An attack "wins" when the seat has won the game by the end of this combat against
 * every declaration of blockers. The winning attack looked for is every creature at one opponent, so with several
 * opponents a win that needs the attackers split is not found.
 */
export function missedLethal(
  state: GameState,
  seat: SeatId,
  action: Action,
  steps: number = DEFAULT_STEPS,
): LethalFinding {
  const d = attackDecision(state, seat);
  const claim = winClaim(seat, state.turn.number);
  const wins = (a: Action): Verdict => {
    const next = after(state, seat, a);
    return next === null ? 'no' : prove(next, claim, { steps }).verdict;
  };
  const own = wins(action);
  if (own === 'yes') return { kind: 'taken' };
  let cut = own === 'unknown';
  for (const attack of allIn(state, d)) {
    if (attack.attacks.length === 0) continue;
    const verdict = wins(attack);
    if (verdict === 'yes')
      return own === 'no' ? { kind: 'missed', winning: attack } : { kind: 'undecided' };
    if (verdict === 'unknown') cut = true;
  }
  return { kind: cut ? 'undecided' : 'none' };
}

/** The rest of `seat`'s turn: the agent answers its own decisions, the others follow `line` and otherwise pass. */
async function finishTurn(
  from: GameState,
  seat: SeatId,
  line: readonly Step[],
  decide: Decide,
): Promise<GameState | null> {
  const theirs = line.filter((s) => s.seat !== seat && s.action.kind !== 'pass');
  const turn = from.turn.number;
  let state = from;
  for (let i = 0; i < MAX_TURN_ACTIONS; i += 1) {
    if (state.result !== null || state.turn.number !== turn) return state;
    const d = state.pending;
    if (d === null) return null;
    let next: GameState | null = null;
    if (d.seat === seat) {
      next = after(state, seat, await decide(state, seat));
    } else if (d.kind === 'priority') {
      next = after(state, d.seat, { kind: 'pass' });
    } else {
      const planned = theirs.findIndex((s) => s.seat === d.seat && s.action.kind === d.kind);
      const step = planned < 0 ? undefined : theirs.splice(planned, 1)[0];
      if (step !== undefined) next = after(state, d.seat, step.action);
      for (const a of next === null ? legalActionsForDecision(d) : []) {
        if (a.kind !== 'concede') next = after(state, d.seat, a);
        if (next !== null) break;
      }
    }
    if (next === null) return null;
    state = next;
  }
  return null;
}

/**
 * Did the attack hand the opponents a kill? 'suicidal' needs three proofs: after the attack the opponents can block
 * and then attack so that the seat has lost before its next turn, against every block of the seat; the same holds
 * after what the agent itself did with the rest of its turn (a blocker cast after combat counts); and it does not hold
 * when the seat attacks with nothing it is not forced to attack with.
 */
export async function suicidalAttack(
  state: GameState,
  seat: SeatId,
  action: Action,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<SuicideFinding> {
  const d = attackDecision(state, seat);
  if (action.kind !== 'declareAttackers') throw new Error('not a declaration of attackers');
  const free = action.attacks.filter((a) => !d.mustAttack.includes(a.attacker));
  if (free.length === 0) return { kind: 'no-attack' };
  // The first two proofs are on the board alone. The last one, from the end of the agent's turn, is the one that
  // calls the attack a blunder, so it also gives way to what the agent could still do with its own cards.
  const claim = deathClaim(state, seat, false);
  const budget = (): Budget => ({ steps });
  const table = new CombatTable();

  const attacked = after(state, seat, action);
  if (attacked === null) return { kind: 'undecided' };
  const first = budget();
  const exposed = prove(attacked, claim, first, table);
  if (exposed.verdict === 'no') return { kind: 'safe' };
  if (exposed.verdict === 'unknown') return { kind: first.cut ? 'undecided' : 'no-kill-found' };

  const home: Action = {
    kind: 'declareAttackers',
    attacks: action.attacks.filter((a) => d.mustAttack.includes(a.attacker)),
  };
  const stayed = after(state, seat, home);
  if (stayed === null) return { kind: 'undecided' };
  const atHome = prove(stayed, claim, budget(), table).verdict;
  if (atHome !== 'no') return { kind: atHome === 'yes' ? 'doomed' : 'undecided' };

  const end = await finishTurn(attacked, seat, exposed.line, decide);
  if (end === null) return { kind: 'undecided' };
  const later = prove(end, deathClaim(state, seat, true), budget(), table);
  if (later.verdict === 'unknown') return { kind: 'undecided' };
  return later.verdict === 'yes' ? { kind: 'suicidal', line: later.line } : { kind: 'saved-later' };
}
