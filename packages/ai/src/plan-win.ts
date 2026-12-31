/**
 * A winning attack for the Claude opponent (the owner's three-player game: Claude attacked one opponent when
 * splitting its attackers between both would have won the game). The model is poor at this arithmetic, so code
 * finds the split, tells the planner (`escalationFor` in `plan-escalation.ts`), and makes the attack itself when
 * the plan attacks some other way (`PlannedAgent`).
 *
 * An attack wins when every opponent still in the game takes combat damage at least equal to its life, even if
 * that opponent's untapped creatures each block one of the biggest attackers sent at it. Only the attacked player's
 * creatures may block an attacker (CR 509.1a, CR 508.5 (defending player)), so each opponent's blockers count against
 * its own group only. The estimate ignores what the board does not show or what makes blocking easier than one
 * blocker for one attacker: combat tricks, fogs, flash blockers, a creature that can block several attackers. It
 * ignores what would only add damage too (trample, evasion, menace, burn), and counts life only (not poison or
 * commander damage). So a "win" here holds against the board as it stands.
 *
 * Every ready attacker attacks: adding an attacker to a group never lowers the damage that gets through (it either
 * adds its power, or it is blocked instead of a smaller one, which then gets through).
 */
import type {
  Action,
  AttackTarget,
  DeclareAttackersDecision,
  GameView,
  ObjectId,
  ObjectView,
  SeatId,
} from '@commander-arena/engine';

interface Attacker {
  readonly id: ObjectId;
  readonly power: number;
  /** The opponents it may attack. */
  readonly seats: readonly SeatId[];
}

interface Defender {
  readonly seat: SeatId;
  readonly life: number;
  /** Its untapped creatures. */
  readonly blockers: number;
}

/** Search nodes at most: past this the search gives up and claims no win. */
const MAX_NODES = 50_000;

const isCreature = (o: ObjectView) => o.types.includes('creature');
const powerOf = (o: ObjectView) => Math.max(0, o.power ?? 0);
const powerById = (view: GameView, id: ObjectId) =>
  Math.max(0, view.battlefield.find((o) => o.id === id)?.power ?? 0);

/**
 * Which opponent each attacker attacks so that every defender loses, or null. Attackers go biggest first, so the
 * first `blockers` attackers of a group are the ones its blockers stop; the state of each group is the blockers it
 * has used (capped) and the damage through (capped at its life).
 */
export function splitToWin(
  attackers: readonly Attacker[],
  defenders: readonly Defender[],
): Map<ObjectId, SeatId> | null {
  if (defenders.length === 0) return null;
  const order = [...attackers]
    .filter((a) => a.seats.some((s) => defenders.some((d) => d.seat === s)))
    .sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
  const rest: number[] = [];
  for (let i = order.length - 1, sum = 0; i >= 0; i--) {
    sum += order[i]?.power ?? 0;
    rest[i] = sum;
  }
  const used = defenders.map(() => 0);
  const through = defenders.map(() => 0);
  const choice: SeatId[] = [];
  const dead = new Set<string>();
  let nodes = 0;

  const search = (i: number): boolean => {
    const short = defenders.reduce((sum, d, j) => sum + d.life - (through[j] ?? 0), 0);
    if (short <= 0) return true;
    if (i >= order.length || (rest[i] ?? 0) < short || ++nodes > MAX_NODES) return false;
    const key = `${i}|${used.join(',')}|${through.join(',')}`;
    if (dead.has(key)) return false;
    const a = order[i];
    if (a === undefined) return false;
    for (const [j, d] of defenders.entries()) {
      if (!a.seats.includes(d.seat)) continue;
      const u = used[j] ?? 0;
      const t = through[j] ?? 0;
      if (u < d.blockers) used[j] = u + 1;
      else through[j] = Math.min(d.life, t + a.power);
      choice[i] = d.seat;
      if (search(i + 1)) return true;
      used[j] = u;
      through[j] = t;
    }
    dead.add(key);
    return false;
  };

  if (!search(0)) return null;
  const out = new Map<ObjectId, SeatId>();
  for (const [i, a] of order.entries()) {
    const seat = choice[i] ?? a.seats[0];
    if (seat !== undefined) out.set(a.id, seat);
  }
  return out;
}

function defenders(view: GameView): Defender[] {
  return view.seats
    .filter((s) => s.id !== view.viewer && !s.hasLost)
    .map((s) => ({
      seat: s.id,
      life: s.life,
      blockers: view.battlefield.filter((o) => o.controller === s.id && isCreature(o) && !o.tapped)
        .length,
    }));
}

/**
 * The winning split with the seat's creatures that can attack now (untapped, not summoning sick), for a plan made
 * before combat: each may attack any opponent, as far as the view says. Null when no split wins.
 */
export function winningSplitOnBoard(view: GameView): Map<ObjectId, SeatId> | null {
  const foes = defenders(view);
  const seats = foes.map((d) => d.seat);
  const ready = view.battlefield
    .filter((o) => o.controller === view.viewer && isCreature(o) && !o.tapped && !o.summoningSick)
    .map((o) => ({ id: o.id, power: powerOf(o), seats }));
  return splitToWin(ready, foes);
}

/** The line that tells the planner about a winning split, or null. */
export function winText(view: GameView): string | null {
  const split = winningSplitOnBoard(view);
  if (split === null) return null;
  const groups = new Map<SeatId, ObjectId[]>();
  for (const [id, seat] of split) groups.set(seat, [...(groups.get(seat) ?? []), id]);
  const parts = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([seat, ids]) => `seat ${seat} with ${ids.join(', ')}`);
  return `an attack wins the game this turn: attacking ${parts.join(' and ')} kills every opponent, even if their untapped creatures block your biggest attackers (combat tricks not counted). Plan this attack`;
}

function playerTarget(targets: readonly AttackTarget[], seat: SeatId): AttackTarget | undefined {
  return targets.find((t) => t.kind === 'player' && t.seat === seat);
}

/**
 * The declaration of a winning attack at the declare attackers decision, or null. Not made when the decision has
 * an attack cost or a limit (the executor knows those).
 */
export function winningAttack(view: GameView, d: DeclareAttackersDecision): Action | null {
  if (
    d.attackCosts !== undefined ||
    d.maxAttackers !== undefined ||
    d.attackLimits !== undefined ||
    d.cantAttackAlone !== undefined
  )
    return null;
  const foes = defenders(view);
  const attackers = d.candidates.map((c) => ({
    id: c.attacker,
    power: powerById(view, c.attacker),
    seats: foes.map((f) => f.seat).filter((s) => playerTarget(c.targets, s) !== undefined),
  }));
  const split = splitToWin(attackers, foes);
  if (split === null) return null;
  const attacks: { attacker: ObjectId; target: AttackTarget }[] = [];
  for (const c of d.candidates) {
    const seat = split.get(c.attacker);
    const target =
      seat !== undefined
        ? playerTarget(c.targets, seat)
        : d.mustAttack.includes(c.attacker)
          ? c.targets[0]
          : undefined;
    if (target !== undefined) attacks.push({ attacker: c.attacker, target });
  }
  return { kind: 'declareAttackers', attacks };
}

/** Whether a declaration wins by the same estimate: every opponent's group gets its life past its blockers. */
export function attackWins(view: GameView, action: Action): boolean {
  if (action.kind !== 'declareAttackers') return false;
  const foes = defenders(view);
  if (foes.length === 0) return false;
  return foes.every((f) => {
    const through = action.attacks
      .filter((a) => a.target.kind === 'player' && a.target.seat === f.seat)
      .map((a) => powerById(view, a.attacker))
      .sort((x, y) => y - x)
      .slice(f.blockers)
      .reduce((sum, p) => sum + p, 0);
    return through >= f.life;
  });
}
