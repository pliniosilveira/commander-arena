/**
 * The look-ahead of the attack search (issue 653, step 5; `heuristic-combat-look.ts` has the idea). The search
 * of `heuristic-attacks.ts` has scored each candidate attack by playing the combat out, with the opponent's
 * next attack estimated by `crackBackPenalty`. Here "no attack" and the best two other candidates are played
 * on from the end of that combat to the start of the agent's next turn, and each is scored again:
 * `evaluate` of that position (the opponent's attack is then played, not estimated), less the part of the
 * crack-back the play-out cannot see (the creature the opponent may still cast and attack with from a hand the
 * sample dealt it differently: `hiddenAttackersOf`, the opponent profile), plus the library clock's life term.
 * The candidates the look did not reach keep the combat-only score and are left out of the choice.
 */
import type { GameState, GameView, SeatId } from '@commander-arena/engine';
import type { Budget } from './heuristic-budget';
import { type Look, lookSet } from './heuristic-combat-look';
import { crackBackPenalty } from './heuristic-crack-back';
import type { HiddenAttacker } from './heuristic-threats';
import type { AgentWeights } from './weights';

/** What one candidate attack came to when the combat was played out against one assumed opponent. */
export interface Played {
  readonly raw: number;
  readonly crack: number;
  /** The life the opponent loses in it. */
  readonly dealt: number;
  /** What the defender's likely trick costs the agent in it (`trickTerm`, zero or less; 0 with no trick). */
  readonly trick: number;
  /** What the commanders that left the battlefield in it cost past their bodies (`taxLost`), part of `raw`. */
  readonly tax: number;
  /** The state at the end of the combat (the sample itself for "no attack"), and the agent's view of it. */
  readonly end: GameState;
  readonly view: GameView;
}

/** One candidate attack with its numbers, played out against an opponent that makes its best block. */
export interface Scored<O> {
  readonly o: O;
  readonly raw: number;
  /** `raw` of the combat alone (`raw` itself is the next turn's once the look-ahead has run). */
  readonly combatRaw: number;
  readonly crack: number;
  readonly dealt: number;
  readonly trick: number;
  /** The score the choice is made by: `raw`, `crack`, `dealt` and `trick` as the search weighs them. */
  readonly score: number;
  /** The play of the combat. */
  readonly play: Played;
}

type Numbers = { raw: number; crack: number; dealt: number; trick: number };

export interface AttackLook<O> {
  readonly look: Look;
  readonly budget: Budget;
  readonly weights: AgentWeights;
  readonly me: SeatId;
  readonly opp: SeatId;
  /** The opponent's life before the attack. */
  readonly oppLife: number;
  readonly hidden: ReadonlyMap<SeatId, HiddenAttacker>;
  /** The state the next turn is played from: the end of the combat, or "no attack" declared on the sample. */
  readonly start: (s: Scored<O>, p: Played) => GameState | null;
  /** Whether a candidate is "no attack". */
  readonly isHome: (o: O) => boolean;
  /** The score of a candidate's numbers (the library clock's weighting, `scoreOf` of the search). */
  readonly scoreOf: (c: Numbers) => number;
}

/**
 * The scored candidates played to the next turn (re-scored), or null when the budget did not allow "no attack"
 * and one other. `ranked` is every candidate best first, `chosen` the search's choice (played first, so the
 * budget reaches it before the rest).
 */
export function lookAtAttacks<O>(
  a: AttackLook<O>,
  ranked: readonly Scored<O>[],
  chosen: Scored<O>,
): Scored<O>[] | null {
  const home = ranked.find((s) => a.isHome(s.o));
  if (home === undefined) return null;
  // Ranked without the crack-back: it is what the look replaces, and a candidate the formula fears too much
  // must still be played (the search's own choice is looked at as well).
  const calm = (s: Scored<O>): number =>
    a.scoreOf({ raw: s.raw, crack: 0, dealt: s.dealt, trick: s.trick });
  const set = lookSet(
    [...ranked].sort((x, y) => calm(y) - calm(x)),
    home,
    calm,
    a.weights.attacks.lookMargin,
  );
  const order = [...new Set([chosen, home, ...set])];
  const search = a.budget.search();
  const w = a.weights;
  const hasHidden = a.hidden.size > 0;
  const out = new Map<Scored<O>, Scored<O>>();
  let done = 0;
  const numbersOf = (s: Scored<O>, p: Played): Numbers | null => {
    const from = a.start(s, p);
    const next = from === null ? null : a.look.next(from);
    done += 1;
    if (next === null) return null;
    // What the play-out does not show of the opponent's next attack: the creature it may cast from a hand
    // the sample dealt differently (`hiddenAttackersOf`), at the share of the chance that it holds one.
    const unseen = hasHidden
      ? Math.max(crackBackPenalty(p.view, a.me, w, a.hidden) - crackBackPenalty(p.view, a.me, w), 0)
      : 0;
    const life = next.seats.find((x) => x.id === a.opp)?.life ?? a.oppLife;
    return {
      // The look scores the board of the next turn; what a lost commander costs past its body is not on it.
      raw: a.look.score(next) + p.tax,
      crack: unseen,
      dealt: Math.max(a.oppLife - life, 0),
      // The combat's trick term: the play-out to the next turn starts from the combat without the trick.
      trick: p.trick,
    };
  };
  for (const s of order) {
    if (search.expired(done) !== null) break;
    const c = numbersOf(s, s.play);
    if (c === null) continue;
    out.set(s, { ...s, ...c, score: a.scoreOf(c) });
  }
  const looked = [...out.values()];
  const hasHome = looked.some((s) => a.isHome(s.o));
  return hasHome && looked.length >= 2 ? looked : null;
}
