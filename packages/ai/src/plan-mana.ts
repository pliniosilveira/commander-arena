/**
 * The mana check of a turn plan when it arrives (issue 624). In a comparison of 360 turn plans of Claude on 60 precon
 * positions, 12% broke mid-turn, and three in four of those cast one spell too many: the mana ran out before a later
 * step, the step was not legal when its turn came, and the follower asked for a new plan (a call, and a failure
 * that counts towards the escalation to the strongest model). The model writes the whole turn at once and miscounts
 * what its lands make after a land that enters tapped or a first spell.
 *
 * So, in the seat's own main phase, the plan's land drops and spells are counted in order against the mana the seat
 * has (`heuristic-mana.ts`): a spell that cannot be paid after the steps kept before it is dropped from the plan on
 * arrival, and the rest of the plan is followed. The count only drops a step when it is sure:
 * - it is skipped entirely when the estimate is short of the engine's own count: a spell the priority options list
 *   as castable now (the engine checks its payment) that the estimate cannot pay;
 * - it stops at a step that may add mana or make later spells cheaper (a mana rock or a ritual, a Treasure, a cost
 *   reduction), at an activated ability (its cost is not read here) and at a land drop whose mana it cannot read
 *   (a fetch land); a creature's "{T}: Add" does not stop it, since a creature cast this turn cannot tap (CR 302.6)
 *   unless it has haste;
 * - a land that enters tapped only under a condition ("unless ...") is counted as untapped; a filter land
 *   ("{1}, {T}: Add {U}{R}.") as the mana it adds, less the mana it costs.
 *
 * The same costs guide the payment of each planned spell (`laterCosts`): the follower pays it with the sources that
 * leave the plan's later spells payable (`payHolding`), where the automatic payment could tap the one land of a colour
 * a later spell needs.
 */
import type { GameView, ObjectView, PendingDecision } from '@commander-arena/engine';
import { canPayAll, ownUnits, type Unit, unitsOf } from './heuristic-mana';
import type { Plan, PlanStep } from './plan-types';

/** A step whose card may add mana or lower later costs: the count stops before relying on what follows it. */
const MAY_ADD_MANA =
  /\badd \{|\badd (?:one|two|three|x) mana|treasure|gold token|costs? (?:\{[^}]*\} )*(?:\w+ )?less|search your library/i;
/** A land that always enters tapped (not "enters tapped unless ..."). */
const ENTERS_TAPPED = /\benters (?:the battlefield )?tapped\./i;
/** A filter land: pay generic mana and tap it for two or more mana of its colours. */
const FILTER = /\{(\d+)\}, \{T\}: Add ((?:\{[WUBRGC]\}){2,})\./i;
/** A creature's own "{T}: Add" ability: no mana the turn it is cast without haste (CR 302.6). */
const TAP_FOR_MANA = /\{T\}: Add [^.]*\./gi;

/** True when the card cast may add mana this turn or lower later costs (see the module comment). */
function mayAddMana(card: ObjectView): boolean {
  const sick = card.types.includes('creature') && !/\bhaste\b/i.test(card.oracleText);
  return MAY_ADD_MANA.test(sick ? card.oracleText.replace(TAP_FOR_MANA, '') : card.oracleText);
}

export interface ManaCheck {
  /** The plan without the steps the mana cannot pay. */
  readonly plan: Plan;
  /** The steps dropped, by their index in the plan as it arrived. */
  readonly dropped: readonly number[];
}

function visible(view: GameView): ObjectView[] {
  return view.seats.flatMap((s) => [...(s.hand ?? []), ...s.command, ...s.graveyard]);
}

/** The mana symbols a cast step pays: the cost now, with X as the plan's value. */
function costOf(card: ObjectView, step: PlanStep): string[] | null {
  const cost = card.castCost ?? card.manaCost;
  if (cost === null || cost === undefined) return null;
  const xs = cost.filter((s) => s.replace(/[{}]/g, '') === 'X').length;
  return xs > 0 && step.x !== null && step.x > 0 ? [...cost, String(step.x * xs)] : [...cost];
}

/** True when the estimate of the seat's mana is short of what the engine says it can cast now. */
function estimateShort(view: GameView, d: PendingDecision, units: readonly Unit[]): boolean {
  if (d.kind !== 'priority') return true;
  const cards = visible(view);
  return d.options.some((o) => {
    if (o.kind !== 'castSpell' || o.alternative !== undefined) return false;
    const card = cards.find((c) => c.id === o.object);
    const cost = card === undefined ? null : (card.castCost ?? card.manaCost);
    return cost !== null && cost !== undefined && !canPayAll([cost], units);
  });
}

/**
 * The plan with the spells the seat's mana cannot pay dropped, counting from step `first` (see the module comment).
 * The plan as it is when nothing is dropped.
 */
export function checkMana(
  plan: Plan,
  view: GameView,
  d: PendingDecision,
  first: number,
): ManaCheck {
  const none: ManaCheck = { plan, dropped: [] };
  const seat = view.seats.find((s) => s.id === view.viewer);
  const units: Unit[] = [...ownUnits(view), ...(seat?.manaPool ?? []).map((m): Unit => [m.color])];
  if (estimateShort(view, d, units)) return none;
  const cards = visible(view);
  const maxSpeed = seat?.speed === 4;
  let lands = view.battlefield.filter(
    (o) => o.controller === view.viewer && o.types.includes('land'),
  ).length;
  const kept: (readonly string[])[] = [];
  const dropped: number[] = [];
  for (let i = first; i < plan.steps.length; i += 1) {
    const step = plan.steps[i];
    if (step === undefined || step.action === 'attack' || step.action === 'holdMana') continue;
    if (step.action === 'activate') break;
    const card = cards.find((c) => c.id === step.object);
    if (card === undefined) break;
    if (step.action === 'playLand') {
      lands += 1;
      if (ENTERS_TAPPED.test(card.oracleText)) continue;
      const made = unitsOf(card, maxSpeed, lands);
      const filter = made.length === 0 ? FILTER.exec(card.oracleText) : null;
      if (filter !== null) {
        units.push(
          ...[...(filter[2] ?? '').matchAll(/\{([WUBRGC])\}/g)].map((m) => [m[1]] as Unit),
        );
        kept.push([filter[1] ?? '0']);
        continue;
      }
      if (made.length === 0 && MAY_ADD_MANA.test(card.oracleText)) break;
      units.push(...made);
      continue;
    }
    const cost = costOf(card, step);
    if (cost === null) break;
    if (!canPayAll([...kept, cost], units)) {
      dropped.push(i);
      continue;
    }
    kept.push(cost);
    if (mayAddMana(card)) break;
  }
  if (dropped.length === 0) return none;
  return { plan: { ...plan, steps: plan.steps.filter((_, i) => !dropped.includes(i)) }, dropped };
}

/**
 * The mana symbols of the plan's spells after step `from` that are still in the hand or the command zone, up to the
 * first step the count of `checkMana` would stop at; empty when there is none. What the payment of the spell being
 * cast now should leave payable.
 */
export function laterCosts(plan: Plan, view: GameView, from: number): string[] {
  const cards = visible(view);
  const symbols: string[] = [];
  for (const step of plan.steps.slice(from)) {
    if (step.action === 'attack' || step.action === 'holdMana') continue;
    if (step.action !== 'cast') break;
    const card = cards.find((c) => c.id === step.object);
    const cost = card === undefined ? null : costOf(card, step);
    if (card === undefined || cost === null) break;
    symbols.push(...cost);
    if (mayAddMana(card)) break;
  }
  return symbols;
}
