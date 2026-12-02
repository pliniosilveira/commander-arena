/**
 * When the soft triggers of `plan-triggers.ts` are worth a call to the checker (issue 624, the owner's game of
 * issue 747: a check after nearly every opponent spell and every creature death used up the turn's calls).
 *
 * - Batching: soft triggers wait until a decision where the seat has a real choice (`hasRealChoice`), and one
 *   check then covers every trigger pending; deaths in a combat damage step are one check after the damage.
 * - Nothing to decide: in another seat's turn, a check is made only if the seat could answer
 *   (`responseAvailable`): a spell it can cast with its untapped mana or a non-mana activated ability among the
 *   legal plays, or a block decision coming or pending that the plan covers. Otherwise the triggers are skipped.
 */
import type { GameView, ObjectView, PendingDecision } from '@commander-arena/engine';
import { canPayAll, ownUnits, type Unit } from './heuristic-mana';
import type { Plan } from './plan-types';

/** True when the decision offers the seat a choice worth a plan: a spell, an ability, a land, an attack or a block. */
export function hasRealChoice(view: GameView, d: PendingDecision): boolean {
  if (d.kind === 'declareAttackers' || d.kind === 'declareBlockers') return true;
  if (d.kind !== 'priority') return false;
  const ownMain =
    view.activeSeat === view.viewer &&
    (view.step === 'precombatMain' || view.step === 'postcombatMain');
  return d.options.some(
    (o) => o.kind === 'castSpell' || o.kind === 'activate' || (ownMain && o.kind === 'playLand'),
  );
}

function visible(view: GameView): ObjectView[] {
  return [
    ...view.battlefield,
    ...view.exile,
    ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
  ];
}

/** The mana the seat has now: its untapped sources and its pool. */
function units(view: GameView) {
  const pool = view.seats.find((s) => s.id === view.viewer)?.manaPool ?? [];
  return [...ownUnits(view), ...pool.map((m): Unit => [m.color])];
}

/** True when the seat could answer in another seat's turn (see the module comment). */
export function responseAvailable(view: GameView, d: PendingDecision, plan: Plan): boolean {
  if (d.kind === 'declareBlockers') return plan.blocks.length > 0;
  const attacked = (view.combat?.attackers ?? []).some(({ target }) =>
    target.kind === 'player'
      ? target.seat === view.viewer
      : view.battlefield.some((o) => o.id === target.object && o.controller === view.viewer),
  );
  const blocksAhead =
    attacked &&
    plan.blocks.length > 0 &&
    (view.step === 'declareAttackers' || view.step === 'beginningOfCombat');
  if (blocksAhead) return true;
  if (d.kind !== 'priority') return false;
  const objects = visible(view);
  const mana = units(view);
  return d.options.some((o) => {
    if (o.kind === 'activate') return true;
    if (o.kind !== 'castSpell') return false;
    const card = objects.find((x) => x.id === o.object);
    if (card === undefined) return false;
    const cost = card.castCost ?? card.manaCost ?? [];
    return o.alternative === 'free' || canPayAll([cost], mana);
  });
}
