/**
 * What the agent's turn exposes to each category of answer (issue 1152, step 2): the turn planner asks about the
 * answers that can hurt what the agent is about to do, not only about the likeliest ones. A player casting a big
 * spell into open blue mana thinks of the counterspell; one with no creature in play does not fear a pump trick.
 *
 * Each category gets a number from 0 (nothing of the agent's can be hurt by it: no scenario) to 1 (as exposed as it
 * gets), read from the agent's view: its creatures on the battlefield and the spells of its hand it can pay for now
 * (what its lines can cast this turn).
 *  - counter: the biggest spell it can cast, by mana value, over `COUNTER_FULL`;
 *  - wipe: the worth of its creatures and of the creature spells it can cast, over `WIPE_FULL`;
 *  - removal and trick: what losing its most valuable creature (one on the battlefield or one it can cast; for a
 *    trick only one in play, the combat's) costs it (`lossValue`), over `CREATURE_FULL`;
 *  - flash and threat: always 1 (a creature that comes at the agent finds it whatever it does);
 *  - late (a creature an opponent casts on its own turn): 1 when the agent holds removal that would answer it, a half
 *    otherwise (it still blocks and attacks from then on).
 * `heuristic-threats.ts` ranks the categories by chance times impact times exposure, and drops those at 0.
 */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { isCreature, isLand, manaValueOf } from './casual-view';
import { creatureValue, lossValue } from './evaluate';
import { canPayAll, landCount, unitsOf } from './heuristic-mana';
import type { Answer } from './heuristic-plan-types';
import { isRemovalSpell } from './heuristic-targets';
import type { AgentWeights } from './weights';

/** How exposed the agent's turn is to each category, 0 to 1. */
export type Exposure = Readonly<Record<Answer['kind'], number>>;

/** The mana value of a spell that is as exposed to a counterspell as it gets (a bound of the search). */
export const COUNTER_FULL = 5;
/** The worth of a board that is as exposed to a wipe as it gets (a bound of the search). */
export const WIPE_FULL = 15;
/** The loss of one creature that is as exposed to removal or a trick as it gets (a bound of the search). */
export const CREATURE_FULL = 8;

/** The same exposure to every category: what a caller with nothing to say about the agent's turn uses. */
export const FULL_EXPOSURE: Exposure = {
  counter: 1,
  wipe: 1,
  removal: 1,
  trick: 1,
  flash: 1,
  threat: 1,
  late: 1,
};

/** As a creature on the battlefield, for its value: a creature card in hand is valued as it would enter. */
const asOnBoard = (o: ObjectView): ObjectView => ({
  ...o,
  zone: 'battlefield',
  power: o.power ?? 0,
  toughness: o.toughness ?? 0,
  tapped: false,
});

/** What the agent's turn exposes to each category of answer (see the module comment). */
export function exposureOf(view: GameView, weights: AgentWeights): Exposure {
  const me = view.viewer;
  const lands = landCount(view, me);
  const units = view.battlefield
    .filter((o) => o.controller === me)
    .flatMap((o) => unitsOf(o, false, lands));
  const hand = view.seats.find((s) => s.id === me)?.hand ?? [];
  const castable = hand.filter(
    (o) => !isLand(o) && canPayAll([o.castCost ?? o.manaCost ?? []], units),
  );
  const mine = view.battlefield.filter((o) => o.controller === me && isCreature(o));
  const cast = castable.filter((o) => o.types.includes('creature')).map(asOnBoard);
  const biggestSpell = Math.max(0, ...castable.map(manaValueOf));
  const board = [...mine, ...cast].reduce((s, o) => s + creatureValue(o, weights), 0);
  const worstLoss = (cs: readonly ObjectView[]): number =>
    Math.max(0, ...cs.map((o) => lossValue(o, weights)));
  const share = (x: number, full: number): number => Math.min(1, Math.max(0, x / full));
  return {
    counter: share(biggestSpell, COUNTER_FULL),
    wipe: share(board, WIPE_FULL),
    removal: share(worstLoss([...mine, ...cast]), CREATURE_FULL),
    trick: share(worstLoss(mine), CREATURE_FULL),
    flash: 1,
    threat: 1,
    late: hand.some(isRemovalSpell) ? 1 : 0.5,
  };
}
