/**
 * Whom to attack when there are several opponents (more opponents, issue 479; threat, issue 624). One ranking shared by the casual,
 * greedy and heuristic agents. Each criterion counts only when this attack can act on it:
 *  1. the opponent the attackers can kill (the blocker-aware lethal check of `heuristic-danger.ts`);
 *  2. the one who has the initiative, when the attackers can get combat damage through to them (that takes it, CR 726.2). The
 *     designation exists only once a card of the game has given it, so a game without such a card never ranks by it;
 *  3. the biggest threat (`threat-score.ts`): with no kill on offer, the attack goes where the danger to the agent comes from, not to the
 *     weakest player;
 *  4. then the least life, the most poison counters when an attacker gives poison (infect, toxic), the most commander damage from the
 *     agent's own commander when it attacks (CR 903.10a counts each commander apart), the fewest untapped creatures, the lowest seat.
 * With one living opponent the ranking has one entry, so two-seat play is unchanged.
 */
import type { AttackTarget, GameView, ObjectView, SeatId } from '@commander-arena/engine';
import { poisonDamageOf, poisonOf } from './casual-poison';
import { threatsOf } from './evaluate';
import {
  attackIsLethal,
  breakthrough,
  commanderDamageFrom,
  untappedCreatures,
} from './heuristic-danger';
import { type AgentWeights, DEFAULT_WEIGHTS } from './weights';

/** The living opponents of the viewer, best target first for `attackers`. */
export function rankOpponents(
  view: GameView,
  attackers: readonly ObjectView[],
  weights: AgentWeights = DEFAULT_WEIGHTS,
): SeatId[] {
  const opponents = view.seats.filter((s) => s.id !== view.viewer && !s.hasLost);
  if (opponents.length <= 1) return opponents.map((s) => s.id);
  const givesPoison = attackers.some((o) => poisonDamageOf(o) > 0);
  const ownCommander = attackers.some((o) => o.isCommander && o.owner === view.viewer);
  const threat = threatsOf(view, view.viewer, weights);
  const rows = opponents.map((s) => {
    const blockers = untappedCreatures(view, s.id);
    const through = () => {
      const b = breakthrough(view, attackers, blockers);
      return b.life > 0 || b.poison > 0;
    };
    return {
      seat: s.id,
      lethal: attackIsLethal(view, s.id, attackers),
      initiative: view.initiative === s.id && attackers.length > 0 && through(),
      threat: threat.get(s.id) ?? 0,
      life: s.life,
      poison: givesPoison ? poisonOf(view, s.id) : 0,
      commander: ownCommander ? commanderDamageFrom(view, view.viewer, s.id) : 0,
      blockers: blockers.length,
    };
  });
  rows.sort(
    (a, b) =>
      Number(b.lethal) - Number(a.lethal) ||
      Number(b.initiative) - Number(a.initiative) ||
      b.threat - a.threat ||
      a.life - b.life ||
      b.poison - a.poison ||
      b.commander - a.commander ||
      a.blockers - b.blockers ||
      a.seat - b.seat,
  );
  return rows.map((r) => r.seat);
}

/**
 * The target for one attacker: the ranked seats' player in order, else any other opposing player,
 * else the first offered target (only permanents could be attacked).
 */
export function targetFor(
  view: GameView,
  targets: readonly AttackTarget[],
  ranked: readonly SeatId[],
): AttackTarget | undefined {
  for (const seat of ranked) {
    const t = targets.find((x) => x.kind === 'player' && x.seat === seat);
    if (t !== undefined) return t;
  }
  return targets.find((t) => t.kind === 'player' && t.seat !== view.viewer) ?? targets[0];
}
