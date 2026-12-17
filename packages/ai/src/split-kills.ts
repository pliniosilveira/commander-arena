/**
 * Killing two players or more in one combat (issue 624). The attack ranking aims every attacker at one opponent, so an attack that could kill
 * two players with its creatures split between them killed one, with too much. Here, for each living opponent in the ranking's order, the
 * fewest of the attackers still free that are lethal on that opponent (once that opponent's untapped creatures block: only the attacked player's
 * creatures can block an attacker, CR 506.2, 509.1a, so each kill is checked on its own) are given to that opponent. Only when that kills two
 * opponents or more is the split used; one kill stays the all-in attack of the agents.
 *
 * The attackers left over stay home to block the opponent who survives (a creature that must attack still goes, CR 508.1d); when no opponent
 * survives they join the first kill. A split that the attack tax (CR 508.1h) cannot pay for in full is not used.
 */
import type {
  AttackTarget,
  DeclareAttackersDecision,
  GameView,
  ObjectId,
  ObjectView,
  SeatId,
} from '@commander-arena/engine';
import { targetFor } from './attack-targets';
import { type PlannedAttack, payForAttacks } from './casual-play-rules';
import { poisonDamageOf } from './casual-poison';
import { findObject, powerOf } from './casual-view';
import { attackIsLethal, hitDamage } from './heuristic-danger';

interface Free {
  readonly attacker: ObjectId;
  readonly object: ObjectView;
  readonly targets: readonly AttackTarget[];
}

const atPlayer = (seat: SeatId) => (t: AttackTarget) => t.kind === 'player' && t.seat === seat;

const strength = (o: ObjectView): number => hitDamage(o) + poisonDamageOf(o);

/** The fewest of `free` (that may attack `seat`) that kill `seat`, or null: the strongest first until lethal, then each one left out that is not needed. */
function fewestThatKill(view: GameView, seat: SeatId, free: readonly Free[]): Free[] | null {
  const able = free
    .filter((f) => f.targets.some(atPlayer(seat)))
    .sort(
      (a, b) =>
        strength(b.object) - strength(a.object) ||
        (a.attacker < b.attacker ? -1 : a.attacker > b.attacker ? 1 : 0),
    );
  const kills = (group: readonly Free[]) =>
    attackIsLethal(
      view,
      seat,
      group.map((f) => f.object),
    );
  const n = able.findIndex((_, i) => kills(able.slice(0, i + 1)));
  if (n < 0) return null;
  let group: Free[] = able.slice(0, n + 1);
  // The strongest go first, so a smaller creature may do the work of a big one: leave out each one the kill does not need, keeping the
  // strongest free for the next opponent.
  for (const f of [...group]) {
    const without: Free[] = group.filter((g) => g !== f);
    if (without.length > 0 && kills(without)) group = without;
  }
  return group;
}

/** The attack that kills two opponents or more, as planned attacks paid for, or null when no split does (see the module comment). */
export function splitKills(
  view: GameView,
  d: DeclareAttackersDecision,
  ranked: readonly SeatId[],
): PlannedAttack[] | null {
  if (ranked.length < 2) return null;
  let free: Free[] = d.candidates.flatMap((c) => {
    const object = findObject(view, c.attacker);
    return object === undefined || powerOf(object) <= 0
      ? []
      : [{ attacker: c.attacker, object, targets: c.targets }];
  });
  const plan: PlannedAttack[] = [];
  const killed: SeatId[] = [];
  for (const seat of ranked) {
    const group = fewestThatKill(view, seat, free);
    if (group === null) continue;
    killed.push(seat);
    for (const f of group) {
      const target = f.targets.find(atPlayer(seat));
      if (target !== undefined) plan.push({ ...f, target });
    }
    free = free.filter((f) => !group.includes(f));
  }
  if (killed.length < 2) return null;
  const first = killed[0];
  const everyoneDies = ranked.every((s) => killed.includes(s));
  const required = new Set(d.mustAttack);
  const extra: PlannedAttack[] = d.candidates.flatMap((c) => {
    if (plan.some((p) => p.attacker === c.attacker)) return [];
    const object = findObject(view, c.attacker);
    if (object === undefined) return [];
    const join = everyoneDies && first !== undefined ? c.targets.find(atPlayer(first)) : undefined;
    const target =
      join ?? (required.has(c.attacker) ? targetFor(view, c.targets, ranked) : undefined);
    return target === undefined
      ? []
      : [{ attacker: c.attacker, object, target, targets: c.targets }];
  });
  const paid = payForAttacks(d, [...plan, ...extra], true);
  const same = (a: AttackTarget, b: AttackTarget) => JSON.stringify(a) === JSON.stringify(b);
  const kept = plan.every((p) =>
    paid.some((q) => q.attacker === p.attacker && same(q.target, p.target)),
  );
  // "No more than N creatures can attack each combat" (CR 508.1c): a split the limit would cut is not used.
  const fits = d.maxAttackers === undefined || paid.length <= d.maxAttackers;
  return kept && fits ? paid : null;
}
