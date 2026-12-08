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
import { facesLethal } from './plan-escalation';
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

/**
 * Who makes the scheduled post-combat plan (issue 773 skipped the empty ones; the owner's next Claude game still paid
 * a quarter of its cost for six plans that said "all mana is spent, I pass", each with a free `{T}, sacrifice` or a
 * cycling ability on offer). One rule, in one place:
 * - `skip`: nothing to decide (`hasRealChoice`);
 * - `full`: a land drop or a spell the seat can pay for is left: the planner (Sonnet);
 * - `simple`: only activated abilities are left: the checker's model (Haiku) writes the plan.
 * The priority options already list only the spells and abilities the seat can pay for.
 */
export function postCombatTier(view: GameView, d: PendingDecision): 'skip' | 'simple' | 'full' {
  if (!hasRealChoice(view, d)) return 'skip';
  if (d.kind !== 'priority') return 'full';
  return d.options.some((o) => o.kind === 'playLand' || o.kind === 'castSpell') ? 'full' : 'simple';
}

/**
 * Who makes the scheduled main-phase plan of the seat's own turn. In a comparison of 60 precon positions, a turn with no
 * spell the seat could pay for (a third of them) was a land drop and an attack: no plan of any model broke on one, and
 * the setups differed there no more than elsewhere. One rule, in one place:
 * - `skip`: nothing to play (`hasRealChoice`) and no creature that can attack: the HeuristicAgent plays the turn;
 * - `simple`: no spell or activated ability the seat can pay for, only a land drop or attacks: the checker's model
 *   (Haiku) writes the plan;
 * - `full`: anything else: the planner (Sonnet).
 * The escalation rule (`plan-escalation.ts`: lethal in range, failed plans) still applies on top of `simple` and `full`.
 * The priority options already list only the spells and abilities the seat can pay for.
 */
export function mainTier(view: GameView, d: PendingDecision): 'skip' | 'simple' | 'full' {
  if (d.kind !== 'priority') return 'full';
  const attackers = view.battlefield.some(
    (o) =>
      o.controller === view.viewer && o.types.includes('creature') && !o.tapped && !o.summoningSick,
  );
  if (!hasRealChoice(view, d)) return attackers ? 'simple' : 'skip';
  return d.options.some((o) => o.kind === 'castSpell' || o.kind === 'activate') ? 'full' : 'simple';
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

/** The instant-speed plays the seat could make now: spells it can pay for with its untapped mana, and non-mana abilities. */
export function instantPlays(view: GameView, d: PendingDecision): ObjectView[] {
  if (d.kind !== 'priority') return [];
  const objects = visible(view);
  const mana = units(view);
  const plays: ObjectView[] = [];
  for (const o of d.options) {
    if (o.kind !== 'castSpell' && o.kind !== 'activate') continue;
    const card = objects.find((x) => x.id === o.object);
    if (card === undefined) continue;
    if (o.kind === 'castSpell') {
      const cost = card.castCost ?? card.manaCost ?? [];
      if (o.alternative !== 'free' && !canPayAll([cost], mana)) continue;
    }
    if (!plays.some((p) => p.id === card.id)) plays.push(card);
  }
  return plays;
}

/** A counterspell or a protection effect: worth the planner (`defenseTier`). */
const SUBTLE = /counter target|hexproof|indestructible|protection from|phase out|shroud/i;

/**
 * Who makes the scheduled defensive plan at the start of another seat's turn (the owner's game with two Claude
 * opponents: Sonnet called to say "all my lands are tapped, I will block"). One rule, in one place:
 * - `skip`: no instant-speed play (`instantPlays`); the HeuristicAgent blocks, as for any unplanned decision;
 * - `simple`: exactly one play, neither a counterspell nor a protection effect, and no lethal threat against the
 *   seat (`facesLethal`, the rule of `plan-escalation.ts`): the checker's model (Haiku) writes the plan;
 * - `full`: anything else: the planner (Sonnet); the escalation rule still applies on top.
 * A play the seat gains later in the turn (it untaps, a flash card becomes castable) goes through the soft triggers.
 */
export function defenseTier(view: GameView, d: PendingDecision): 'skip' | 'simple' | 'full' {
  const plays = instantPlays(view, d);
  if (plays.length === 0) return 'skip';
  const subtle = plays.some((p) => SUBTLE.test(p.oracleText));
  return plays.length === 1 && !subtle && !facesLethal(view) ? 'simple' : 'full';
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
