/**
 * How much of a threat each opponent is (issue 624), with three seats or more: one number per opponent, from public information only.
 *
 * - Board: the opponent's own strength, as the evaluator scores it (life, creatures, other permanents, cards in hand and lands, so the
 *   cards and the mana they have are in it), times `threat.board`. The caller passes the strengths, so this module does not import the
 *   evaluator, which imports it.
 * - Closeness to winning: what the opponent's creatures could put through next turn on each other living seat, the creatures of that seat
 *   blocking (`breakthrough`). On the evaluated seat ("me"): `threat.lethalOnMe` when it is lethal, else `threat.pressureOnMe` times the share
 *   of my life it takes. On another seat it counts little (`threat.pressureOthers` times the share of their life): an opponent who finishes
 *   another player brings me closer to winning too. It is heavy (`threat.leader`) only when finishing that player would leave me alone
 *   against them and their board is far stronger than mine (`threat.leaderRatio` times my strength).
 * - What they have done to me so far: the engine's public harm record (`GameView.harm`): damage to me and my permanents, my permanents they
 *   removed or took, the cards they made me discard (`threat.harmDamage`, `harmRemoved`, `harmDiscarded` each).
 *
 * `threatShares` turns the scores into shares that average 1 over the living opponents; with one opponent the share is 1, so two-seat play
 * is unchanged wherever a share weights something.
 */
import type { GameView, ObjectView, SeatId } from '@commander-arena/engine';
import { isCreature } from './casual-view';
import { breakthrough, futureAttackers, verdict } from './heuristic-danger';
import type { AgentWeights } from './weights';

const living = (view: GameView): SeatId[] => view.seats.filter((s) => !s.hasLost).map((s) => s.id);

const lifeOf = (view: GameView, seat: SeatId): number =>
  view.seats.find((s) => s.id === seat)?.life ?? 0;

const creaturesOf = (view: GameView, seat: SeatId): ObjectView[] =>
  view.battlefield.filter((o) => o.controller === seat && isCreature(o));

/** The threat score of each living opponent of `me` (see the module comment). `strength` holds every seat's evaluator strength. */
export function threatScores(
  view: GameView,
  me: SeatId,
  strength: ReadonlyMap<SeatId, number>,
  weights: AgentWeights,
): Map<SeatId, number> {
  const w = weights.threat;
  const seats = living(view);
  const mine = strength.get(me) ?? 0;
  const out = new Map<SeatId, number>();
  for (const them of seats) {
    if (them === me) continue;
    let score = w.board * (strength.get(them) ?? 0);
    const attackers = futureAttackers(view, them);
    for (const victim of seats) {
      if (victim === them || attackers.length === 0) continue;
      const b = breakthrough(view, attackers, creaturesOf(view, victim));
      const lethal = verdict(view, victim, b, weights.danger).lethal;
      const share = Math.min(1, b.life / Math.max(lifeOf(view, victim), 1));
      if (victim === me) {
        score += lethal ? w.lethalOnMe : w.pressureOnMe * share;
      } else {
        score += w.pressureOthers * share;
        const leaves = lethal && seats.length === 3;
        if (leaves && (strength.get(them) ?? 0) > w.leaderRatio * Math.max(mine, 1)) {
          score += w.leader;
        }
      }
    }
    const h = view.harm?.[`${me}:${them}`];
    if (h !== undefined) {
      score += w.harmDamage * h.damage + w.harmRemoved * h.removed + w.harmDiscarded * h.discarded;
    }
    out.set(them, score);
  }
  return out;
}

/**
 * The share of each opponent in `scores`: its score (at least `threat.floor`) over the mean of them, so the shares average 1. Empty for
 * fewer than two opponents: every caller reads a missing share as 1.
 */
export function threatShares(
  scores: ReadonlyMap<SeatId, number>,
  weights: AgentWeights,
): Map<SeatId, number> {
  const out = new Map<SeatId, number>();
  if (scores.size < 2) return out;
  const floor = weights.threat.floor;
  let total = 0;
  for (const v of scores.values()) total += Math.max(v, floor);
  for (const [seat, v] of scores) out.set(seat, (scores.size * Math.max(v, floor)) / total);
  return out;
}

/** `1 + blend * (share - 1)`: a weight that moves from 1 (blend 0) to the share itself (blend 1). */
export const blendShare = (share: number | undefined, blend: number): number =>
  share === undefined ? 1 : 1 + blend * (share - 1);
