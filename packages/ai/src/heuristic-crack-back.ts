/**
 * The crack-back of the HeuristicAgent's attack search (M7c, D-163; `heuristic-attacks.ts`): what the opponents'
 * next attack could cost the agent once its own attack is over, as a score penalty. Every creature an opponent
 * controls untaps and attacks, the agent's untapped creatures block (`breakthrough` in `heuristic-danger.ts`),
 * and what gets through costs the life it takes (`attacks.crackWeight`), plus `attacks.crackDanger` when it
 * leaves the agent in danger, and `attacks.crackLethalShare` of a lost game when it is lethal.
 *
 * Against a deck that can do it (issue 653, step 2b: the opponent profile, `heuristic-profile.ts`), the attack is
 * also counted with a creature cast from the hand that attacks at once (`hiddenAttackersOf` in
 * `heuristic-threats.ts`: haste, or flash), in the share of the chance that the opponent holds one. A deck with
 * no such creature it can pay for is feared for its battlefield alone.
 *
 * An attacker whose text, or the text of an Aura or Equipment on it, reads "Whenever ... attacks, ... tap target
 * creature" (Octopus Umbra) takes a blocker away as it attacks: the blockers are counted without the ones those
 * triggers would tap, the worst for the agent first (`afterTaps`).
 */
import type { GameView, ObjectId, ObjectView, SeatId } from '@commander-arena/engine';
import { hasKeyword } from './casual-view';
import { creatureValue, LOSS, lifeValue } from './evaluate';
import { breakthrough, futureAttackers, untappedCreatures, verdict } from './heuristic-danger';
import type { HiddenAttacker } from './heuristic-threats';
import type { AgentWeights } from './weights';

/** "Whenever enchanted creature attacks, you may tap target creature with power 8 or less." */
const TAPS_ON_ATTACK =
  /whenever (?:this creature|enchanted creature|equipped creature) attacks,[^.]*?\btap (?:up to one )?target (?:creature|permanent)([^.]*)/i;
const POWER_AT_MOST = /with power (\d+) or less/i;

/** The most power a creature may have to be tapped by each attack trigger of `attackers` that taps a creature. */
function tapTriggers(view: GameView, attackers: readonly ObjectView[]): number[] {
  const limits: number[] = [];
  for (const a of attackers) {
    const texts = [
      a.oracleText,
      ...(a.attachments ?? []).map((id) => view.battlefield.find((o) => o.id === id)?.oracleText),
    ];
    for (const text of texts) {
      const found = text === undefined ? null : TAPS_ON_ATTACK.exec(text);
      if (found === null) continue;
      const limit = POWER_AT_MOST.exec(found[1] ?? '');
      limits.push(limit === null ? Number.POSITIVE_INFINITY : Number(limit[1]));
    }
  }
  return limits;
}

/** `blockers` less the ones the attack triggers of `attackers` tap: each trigger takes the blocker whose loss lets the most damage through. */
export function afterTaps(
  view: GameView,
  attackers: readonly ObjectView[],
  blockers: readonly ObjectView[],
): readonly ObjectView[] {
  let left = blockers;
  for (const limit of tapTriggers(view, attackers)) {
    let worst: { without: ObjectView[]; life: number } | null = null;
    for (const b of left) {
      if ((b.power ?? 0) > limit) continue;
      const without = left.filter((o) => o !== b);
      const life = breakthrough(view, attackers, without).life;
      if (worst === null || life > worst.life) worst = { without, life };
    }
    if (worst !== null) left = worst.without;
  }
  return left;
}

/**
 * What the opponents' next attack could cost the agent in this position (a score penalty, 0 or more; see the
 * module comment). Used on the view after a simulated combat, where the agent's attackers are tapped. With
 * several opponents each one's loss is weighted by `attackShare`, how likely it is to turn on the agent rather
 * than on the others. `hidden` holds the creature each opponent may cast and attack with at once, and the chance
 * it holds one.
 */
export function crackBackPenalty(
  view: GameView,
  me: SeatId,
  weights: AgentWeights,
  hidden: ReadonlyMap<SeatId, HiddenAttacker> = new Map(),
): number {
  const w = weights.attacks;
  const seat = view.seats.find((s) => s.id === me);
  if (seat === undefined) return 0;
  const blockers = untappedCreatures(view, me);
  const lethal = w.crackLethalShare * LOSS;
  let penalty = 0;
  for (const other of view.seats) {
    if (other.id === me || other.hasLost) continue;
    const attackers = futureAttackers(view, other.id);
    const cost = (extra: readonly ObjectView[]): number | 'lethal' => {
      const all = [...attackers, ...extra];
      const b = breakthrough(view, all, afterTaps(view, all, blockers));
      const v = verdict(view, me, b, weights.danger);
      if (v.lethal) return 'lethal';
      return (
        attackShare(view, other.id, me) *
        (w.crackWeight * (lifeValue(seat.life, weights) - lifeValue(seat.life - b.life, weights)) +
          (v.danger ? w.crackDanger : 0))
      );
    };
    const seen = cost([]);
    // A lethal crack-back is still lethal when the opponent also has others to choose from.
    if (seen === 'lethal') return lethal;
    const h = hidden.get(other.id);
    if (h === undefined || h.chance <= 0) {
      penalty += seen;
      continue;
    }
    const withHidden = cost([h.attacker]);
    penalty += (1 - h.chance) * seen + h.chance * (withHidden === 'lethal' ? lethal : withHidden);
  }
  return penalty;
}

/**
 * How likely `attacker` is to attack `me` rather than another seat, from 0 to 1: its targets (every living
 * seat but itself) weighted by 1 / life, so the one with the least life draws the most attacks. With one
 * possible target (two seats) it is 1.
 */
export function attackShare(view: GameView, attacker: SeatId, me: SeatId): number {
  const targets = view.seats.filter((s) => s.id !== attacker && !s.hasLost);
  const weight = (life: number): number => 1 / Math.max(life, 1);
  const total = targets.reduce((sum, s) => sum + weight(s.life), 0);
  const mine = targets.find((s) => s.id === me);
  return mine === undefined || total === 0 ? 1 : weight(mine.life) / total;
}

/**
 * The view-only attack: the safe attackers, fewer of them while the crack-back would leave the agent in
 * danger. The creature given up is the one that is worth most (the best blocker stays home); a creature
 * that must attack is never given up.
 */
export function guardHome<C extends { readonly attacker: ObjectId; readonly object: ObjectView }>(
  view: GameView,
  me: SeatId,
  safe: readonly C[],
  required: ReadonlySet<ObjectId>,
  weights: AgentWeights,
): C[] {
  let going = [...safe];
  const opps = view.seats.filter((s) => s.id !== me && !s.hasLost).map((s) => s.id);
  while (opps.length > 0 && going.length > 0) {
    const out = new Set(going.map((c) => c.attacker));
    const home = untappedCreatures(view, me).filter(
      (o) => !out.has(o.id) || hasKeyword(o, 'vigilance'),
    );
    const inDanger = opps.some(
      (opp) =>
        verdict(
          view,
          me,
          breakthrough(
            view,
            futureAttackers(view, opp),
            afterTaps(view, futureAttackers(view, opp), home),
          ),
          weights.danger,
        ).danger,
    );
    if (!inDanger) break;
    const best = going
      .filter((c) => !required.has(c.attacker))
      .sort(
        (x, y) =>
          creatureValue(y.object, weights) - creatureValue(x.object, weights) ||
          (x.attacker < y.attacker ? -1 : x.attacker > y.attacker ? 1 : 0),
      )[0];
    if (best === undefined) break;
    going = going.filter((c) => c !== best);
  }
  return going;
}
