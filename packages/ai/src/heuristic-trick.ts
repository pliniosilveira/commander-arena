/**
 * The opponent's combat trick in the attack and block searches (issue 1152): a strong player attacks and blocks
 * against the trick the other side is likely to hold, not against an empty hand. Below, for an attack; the blocks
 * (`heuristic-blocks.ts`) are the mirror: the ATTACKER holds the trick (`trickOf` with its seat), the agent's blocks
 * are its own, and the attacker pumps the blocked attacker whose blockers' loss costs the agent most
 * (`blockTrickPolicy`). The cost is the same `trickTerm`.
 *
 * WHEN. The defender's pool (its hand and library on the sample, `heuristic-threats.ts`) holds a TRICK (an
 * instant-speed spell that helps its own creature: a pump, a keyword, a shield) it can pay for with the mana it
 * has open now, at a chance from `plan.minThreatChance` (the threat scenarios' floor). `trickOf` gives that chance
 * and the sample with its most dangerous such card in the defender's hand (`withThreat`).
 *
 * HOW. Each candidate attack is played out once more on that sample, against a defender that answers with the
 * trick (`trickPolicy`): it makes its best block (`defaultPlan`), then blocks the attacker whose loss costs the agent
 * most (`lossValue`) with its biggest untapped creature that can block it, if the plan left that attacker unblocked
 * and such a creature is left; after blockers are declared it casts the trick on that blocker. The engine resolves
 * it, so whether the pumped blocker kills the attacker is the rules' answer, never a guess at the trick's size. The
 * line is played to the end of the turn (`turnOver`) and scored there: a pump lasts until end of turn (CR 514.2), and
 * the board score must not see the pumped blocker as bigger than it stays.
 *
 * WHAT IT COSTS (`trickTerm`). A card for a card: a creature the trick kills is an even trade with the trick spent
 * on it (the defender has one card fewer for later), so its body is given back. What is left of the loss is what
 * the board score does not see: a commander comes back only at a higher tax, so losing it costs its owner more
 * than its body (`lossValue`, CR 903.8), plus the damage the attack no longer deals. The defender takes the
 * better of the trick line and its plain best block, so the term is never a gain; it is counted at the chance the
 * defender holds a trick. A plain creature therefore attacks as it would with no trick in sight, and a commander
 * the trick could kill stays home.
 */
import {
  type Action,
  type GameState,
  type GameView,
  legalActionsForDecision,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';
import { findObject, isCreature, powerOf } from './casual-view';
import { creatureValue, lossValue } from './evaluate';
import { type Block, defaultPlan } from './heuristic-blockplan';
import type { SimPolicy } from './heuristic-sim';
import { type Opponents, threatsOf, withThreat } from './heuristic-threats';
import { withinBlockBudget } from './legal';
import type { AgentWeights } from './weights';

/**
 * The other side's likely combat answer (a trick, or removal: `heuristic-combat-removal.ts`): the chance it holds one,
 * the sample with it in hand, and its object there.
 */
export interface Trick {
  readonly seat: SeatId;
  readonly chance: number;
  readonly state: GameState;
  readonly object: ObjectId;
}

/**
 * The trick (or, with `kind` 'removal', the removal spell) `defender` likely holds and can cast now at instant speed
 * against the agent's combat (see the module comment), or null.
 */
export function trickOf(
  view: GameView,
  sample: GameState,
  known: Opponents,
  defender: SeatId,
  weights: AgentWeights,
  kind: 'trick' | 'removal' = 'trick',
): Trick | null {
  const threat = threatsOf(view, sample, weights, known, undefined, true).find(
    (t) => t.kind === kind && t.seat === defender,
  );
  if (threat === undefined) return null;
  const state = withThreat(sample, known, threat);
  const object = state.seats.find((s) => s.id === defender)?.hand[0];
  if (object === undefined || state.objects[object]?.card !== threat.card) return null;
  return { seat: defender, chance: threat.chance, state, object };
}

const powerOfId = (v: GameView, id: ObjectId): number => {
  const o = findObject(v, id);
  return o === undefined ? 0 : powerOf(o);
};

/** Whether the turn of `from` is over (its cleanup step done) or the game is: where a trick line is scored. */
export const turnOver =
  (from: GameState) =>
  (s: GameState): boolean =>
    s.result !== null || s.turn.number !== from.turn.number;

/** The blocks of a defender that holds `trick`: its best block, plus the block the trick is cast on. */
function trickBlocks(
  view: GameView,
  d: Parameters<typeof defaultPlan>[1],
  weights: AgentWeights,
): { blocks: Block[]; pumped: ObjectId | null } {
  const blocks = [...defaultPlan(view, d, weights).blocks];
  const used = new Set(blocks.map((b) => b.blocker));
  const value = (id: ObjectId): number => {
    const o = findObject(view, id);
    return o === undefined ? 0 : lossValue(o, weights);
  };
  const target = [...d.attackers]
    .filter((a) => a.minBlockers <= 1)
    .sort((x, y) => value(y.attacker) - value(x.attacker) || (x.attacker < y.attacker ? -1 : 1))[0];
  if (target === undefined) return { blocks, pumped: null };
  const already = blocks.find((b) => b.attacker === target.attacker);
  if (already !== undefined) return { blocks, pumped: already.blocker };
  const power = (id: ObjectId): number => {
    const o = findObject(view, id);
    return o === undefined || !isCreature(o) ? -1 : powerOf(o);
  };
  const blocker = d.candidates
    .filter((c) => !used.has(c.blocker) && c.canBlock.includes(target.attacker))
    .sort((x, y) => power(y.blocker) - power(x.blocker) || (x.blocker < y.blocker ? -1 : 1))[0];
  if (blocker === undefined) return { blocks, pumped: null };
  return {
    blocks: [...blocks, { blocker: blocker.blocker, attacker: target.attacker }],
    pumped: blocker.blocker,
  };
}

/**
 * What the trick's holder does at its other decisions in a play-out: once blockers are declared and the stack is
 * empty, it casts the trick on the creature `on` names (null: it does not cast), and aims it there.
 */
export function castTrick(
  trick: Trick,
  on: (v: GameView) => ObjectId | null,
): NonNullable<SimPolicy['theirChoices']> {
  let target: ObjectId | null = null;
  return (_state, d, view) => {
    if (d.seat !== trick.seat) return null;
    if (d.kind === 'priority' && target === null) {
      const v = view();
      if (v.step !== 'declareBlockers' || v.stack.length > 0) return null;
      if (!d.options.some((o) => o.kind === 'castSpell' && o.object === trick.object)) return null;
      target = on(v);
      return target === null ? null : { kind: 'castSpell', object: trick.object };
    }
    if (d.kind === 'targets' && d.source === trick.object && target !== null) {
      const id = target;
      const option = legalActionsForDecision(d).find(
        (a) =>
          a.kind === 'chooseTargets' && a.targets.some((t) => t.kind === 'object' && t.id === id),
      );
      return option ?? null;
    }
    return null;
  };
}

/**
 * The play-out policy of a defender that answers the agent's attack with `trick` (see the module comment), on top
 * of `base` (the budget's abort and engine). Made for one play-out: it remembers the blocker it pumps.
 */
export function trickPolicy(trick: Trick, base: SimPolicy, weights: AgentWeights): SimPolicy {
  let pumped: ObjectId | null = null;
  return {
    ...base,
    blocks: (v, d): Action => {
      const plan = trickBlocks(v, d, weights);
      const blocks = withinBlockBudget(d, plan.blocks);
      pumped = blocks.some((b) => b.blocker === plan.pumped) ? plan.pumped : null;
      return { kind: 'declareBlockers', blocks };
    },
    theirChoices: castTrick(trick, () => pumped),
  };
}

/**
 * The play-out policy of an attacker that answers the agent's blocks with `trick`: it pumps its blocked attacker
 * whose blockers' loss costs the agent most (`lossValue`), on top of `base`; with nothing blocked, its biggest attacker
 * at the agent, for the damage.
 */
export function blockTrickPolicy(trick: Trick, base: SimPolicy, weights: AgentWeights): SimPolicy {
  const worth = (v: GameView, id: ObjectId): number => {
    const o = findObject(v, id);
    return o === undefined ? 0 : lossValue(o, weights);
  };
  return {
    ...base,
    theirChoices: castTrick(trick, (v) => {
      const blocked = (v.combat?.attackers ?? [])
        .filter((a) => a.blockedBy.length > 0)
        .map((a) => ({ id: a.object, at: Math.max(...a.blockedBy.map((b) => worth(v, b))) }))
        .sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1));
      if (blocked[0] !== undefined) return blocked[0].id;
      // Nothing blocked: the trick can still pump an attacker for more damage, the biggest one at the agent (the
      // view is the trick's holder's, the attacker's: the agent is a player its creatures attack).
      const at = (v.combat?.attackers ?? [])
        .filter((a) => a.target.kind === 'player' && a.target.seat !== v.viewer)
        .map((a) => ({ id: a.object, power: powerOfId(v, a.object) }))
        .sort((x, y) => y.power - x.power || (x.id < y.id ? -1 : 1));
      return at[0]?.id ?? null;
    }),
  };
}

/**
 * What the board score does not see of the creatures that left the battlefield between `before` and `after`: a
 * commander comes back only at a higher tax, so its loss costs its owner more than its body (`lossValue` less
 * `creatureValue`, CR 903.8). Negative for the agent's own, positive for its opponents'.
 */
export function taxLost(before: GameView, after: GameView, weights: AgentWeights): number {
  const alive = new Set(after.battlefield.map((o) => o.id));
  let sum = 0;
  for (const o of before.battlefield) {
    if (!isCreature(o) || !o.isCommander || alive.has(o.id)) continue;
    const past = lossValue(o, weights) - creatureValue(o, weights);
    sum += o.controller === before.viewer ? -past : past;
  }
  return sum;
}

/**
 * What the trick costs the agent in a candidate attack, at the chance the defender holds it (zero or less):
 * `plain` is the candidate's score against the defender's best block, `tricked` its score in the trick line (both
 * with `taxLost`), `before` the agent's view before the attack and `after` its view at the end of the trick line.
 * A card for a card: when the trick was cast, the bodies of the agent's creatures that died are given back.
 */
export function trickTerm(
  trick: Trick,
  plain: number,
  tricked: number,
  before: GameView,
  after: GameView,
  weights: AgentWeights,
): number {
  const me = before.viewer;
  let back = 0;
  if (trickSpent(trick, after)) {
    const alive = new Set(after.battlefield.map((o) => o.id));
    for (const o of before.battlefield) {
      if (o.controller === me && isCreature(o) && !alive.has(o.id))
        back += creatureValue(o, weights);
    }
  }
  return trick.chance * Math.min(tricked + back - plain, 0);
}

/** Whether the defender cast the trick: its hand (hidden from the agent, so by count) is smaller than the trick line's start. */
function trickSpent(trick: Trick, after: GameView): boolean {
  const before = trick.state.seats.find((s) => s.id === trick.seat)?.hand.length ?? 0;
  const now = after.seats.find((s) => s.id === trick.seat)?.handCount ?? before;
  return now < before;
}
