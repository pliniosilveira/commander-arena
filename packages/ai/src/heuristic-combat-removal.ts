/**
 * The other side's removal in the attack and block searches (issue 1152, after the tricks of `heuristic-trick.ts`):
 * a strong player blocks and attacks against the instant-speed removal the other side likely holds.
 *
 * WHEN. The other side's pool holds removal (`heuristic-threats.ts`: destroy, exile, damage, bounce) it can cast at
 * instant speed with the mana it has open now, at a chance from `plan.minThreatChance`; `trickOf` with kind
 * 'removal' gives that chance and the sample with the spell in its hand.
 *
 * HOW. Each candidate is played out once more on that sample, and once blockers are declared the holder casts the
 * removal (`castTrick`) on the agent's creature whose loss turns the combat most:
 *  - the agent attacks (`removalAttackPolicy`): the defender makes its best block (`defaultPlan`) and removes the
 *    blocked attacker whose blockers are worth most to it (they live), or with none blocked the biggest attacker
 *    (its damage is not dealt);
 *  - the agent blocks (`removalBlockPolicy`): the attacker removes the agent's most valuable blocker (`lossValue`),
 *    so its attacker lives, and with two blockers on one attacker the other one dies (the blowout).
 * The engine resolves the spell, so what it does is the rules' answer. The line is played to the end of the turn.
 *
 * WHAT IT COSTS (`removalTerm`). A card for a card: the creature the removal takes is the holder's card spent on it,
 * a trade it would make in any case (at the end of the turn, or on its own turn), so its whole worth to the agent
 * (`lossValue`, its tax included) is given back. What is left is what the combat adds: a blocker that lives, damage
 * not dealt, a second creature lost. The holder takes the better of the removal line and its plain one, so the term
 * is never a gain, counted at the chance it holds the removal. A creature is not kept home for fear of removal that
 * could take it anyway; a double block that removal turns into two lost creatures is not made.
 */
import type { GameView, ObjectId, ObjectView } from '@commander-arena/engine';
import { findObject, isCreature, powerOf } from './casual-view';
import { lossValue } from './evaluate';
import { defaultPlan } from './heuristic-blockplan';
import type { SimPolicy } from './heuristic-sim';
import { castTrick, type Trick } from './heuristic-trick';
import { withinBlockBudget } from './legal';
import type { AgentWeights } from './weights';

/** A play-out policy of the removal's holder, and the agent's creature it aimed the removal at (null: none yet). */
export interface RemovalLine {
  readonly policy: SimPolicy;
  readonly target: () => ObjectId | null;
}

const worthIn = (v: GameView, id: ObjectId, weights: AgentWeights): number => {
  const o = findObject(v, id);
  return o === undefined ? 0 : lossValue(o, weights);
};

/** Removal held by the defender of the agent's attack (see the module comment), on top of `base`. */
export function removalAttackPolicy(
  removal: Trick,
  base: SimPolicy,
  weights: AgentWeights,
): RemovalLine {
  let aimed: ObjectId | null = null;
  const policy: SimPolicy = {
    ...base,
    blocks: (v, d) => ({
      kind: 'declareBlockers',
      blocks: withinBlockBudget(d, defaultPlan(v, d, weights).blocks),
    }),
    theirChoices: castTrick(removal, (v) => {
      const attackers = v.combat?.attackers ?? [];
      const blocked = attackers
        .filter((a) => a.blockedBy.length > 0)
        .map((a) => ({
          id: a.object,
          at: Math.max(...a.blockedBy.map((b) => worthIn(v, b, weights))),
        }))
        .sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1));
      const power = (id: ObjectId): number => {
        const o = findObject(v, id);
        return o === undefined ? 0 : powerOf(o);
      };
      const biggest = attackers
        .map((a) => a.object)
        .sort((x, y) => power(y) - power(x) || (x < y ? -1 : 1));
      aimed = blocked[0]?.id ?? biggest[0] ?? null;
      return aimed;
    }),
  };
  return { policy, target: () => aimed };
}

/** Removal held by the attacker the agent blocks (see the module comment), on top of `base`. */
export function removalBlockPolicy(
  removal: Trick,
  base: SimPolicy,
  weights: AgentWeights,
): RemovalLine {
  let aimed: ObjectId | null = null;
  const policy: SimPolicy = {
    ...base,
    theirChoices: castTrick(removal, (v) => {
      const blockers = (v.combat?.attackers ?? []).flatMap((a) => a.blockedBy);
      aimed =
        [...new Set(blockers)].sort(
          (x, y) => worthIn(v, y, weights) - worthIn(v, x, weights) || (x < y ? -1 : 1),
        )[0] ?? null;
      return aimed;
    }),
  };
  return { policy, target: () => aimed };
}

/**
 * What the removal costs the agent in one candidate, at the chance its holder has it (zero or less): `plain` is the
 * candidate's score without it, `removed` its score in the removal line (both with `taxLost`), `before` the agent's
 * view before combat and `after` its view at the end of the removal line, `target` the creature the removal was
 * aimed at. A card for a card: when that creature left the battlefield, its worth (`lossValue`) is given back.
 */
export function removalTerm(
  removal: Trick,
  plain: number,
  removed: number,
  before: GameView,
  after: GameView,
  target: ObjectId | null,
  weights: AgentWeights,
): number {
  const was: ObjectView | undefined =
    target === null ? undefined : before.battlefield.find((o) => o.id === target);
  const gone =
    was !== undefined && isCreature(was) && !after.battlefield.some((o) => o.id === target);
  const back = gone && was !== undefined ? lossValue(was, weights) : 0;
  return removal.chance * Math.min(removed + back - plain, 0);
}
