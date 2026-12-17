/**
 * The opponents' spells in the play-outs that rank the HeuristicAgent's own abilities (issue 624, issue 653): a
 * cheap, fixed casting rule, so the ranking sees the likely answer to the board each ability leaves (the creature
 * it pumped is killed, the board it grew is wiped, a blocker comes down) instead of an opponent that casts nothing.
 *
 * WHAT IS CAST. In its own main phase, with the stack empty, a seat other than the agent plays a land (the first
 * the engine lists, in the precombat main phase) and then casts from its hand on the sample, one spell at a time,
 * by a fixed priority over what the card's traits say it does (`heuristic-card-traits.ts`, the reading the
 * opponent profile counts, `heuristic-profile.ts`):
 *  1. a wipe, when it is behind on the board: the creatures of the other seats are worth more than its own
 *     (`creatureValue`, the evaluator's);
 *  2. spot removal, when a creature of another seat is worth aiming at (`bestRemovalTarget`, the agent's own
 *     removal rule, for a spell whose text it reads; any creature of another seat otherwise);
 *  3. a creature.
 * Within a step the most expensive card goes first (it spends the mana best), ties by object id. Only a card the
 * engine supports in full and whose traits name one of these is cast: anything else (a card the engine flags, an
 * enchantment, a draw spell, a card with several castable faces) stays in the hand, never guessed at. The engine
 * lists only what is legal and affordable, and pays with `payAuto`.
 *
 * WHAT IT AIMS AT. A removal spell's targets are the agent's own removal pick from the caster's seat
 * (`chooseRemovalTargets`: the most valuable creature worth the spell, an opposing commander first among
 * near-equals); every other choice is left to the play-out's defaults (the casual handlers).
 *
 * WHY THIS AND NOT THE PLANNER'S INNER AGENTS. No search, no budget of its own and no randomness: passing and each
 * ability are played out on the same sample, so the opponent holds the same hand in each, and what it casts
 * differs only by the board the ability left: the response the ranking is to see. The sample's hand is drawn from
 * the opponent's pool (the decklist less its public cards, SPEC A31), the multiset the profile counts.
 */
import type {
  Action,
  GameState,
  GameView,
  ObjectId,
  PendingDecision,
  PriorityDecision,
  SeatId,
  TargetsDecision,
} from '@commander-arena/engine';
import { affordableAnswer } from './affordable-targets';
import { findObject, isCreature } from './casual-view';
import { creatureValue } from './evaluate';
import { type CardTraits, traitsOf } from './heuristic-card-traits';
import { definitionOf } from './heuristic-profile';
import { bestRemovalTarget, chooseRemovalTargets, removalKindOf } from './heuristic-targets';
import type { AgentWeights } from './weights';

/** What another seat does at one of its decisions in the ranking's play-out, or null for the play-out's default. */
export type TheirChoice = (
  state: GameState,
  d: PendingDecision,
  view: () => GameView,
) => Action | null;

type Cast = Extract<PriorityDecision['options'][number], { kind: 'castSpell' }>;

const MAIN = new Set(['precombatMain', 'postcombatMain']);

/** The traits of the card of a hand object on the state, when the engine supports the card in full. */
function supportedTraits(state: GameState, id: ObjectId): CardTraits | null {
  const card = state.objects[id]?.card;
  const def = card === undefined || card === null ? undefined : definitionOf(state, card);
  return def === undefined || def.support !== 'supported' ? null : traitsOf(def);
}

/** The worth of the creatures of `seat` (`mine`) or of every other seat, on its view. */
const boardOf = (view: GameView, seat: SeatId, mine: boolean, w: AgentWeights): number =>
  view.battlefield
    .filter((o) => isCreature(o) && (o.controller === seat) === mine)
    .reduce((sum, o) => sum + creatureValue(o, w), 0);

/** Whether a removal spell in the hand has a creature of another seat to go at (see the module comment). */
function hasAim(view: GameView, id: ObjectId, w: AgentWeights): boolean {
  const spell = findObject(view, id);
  if (spell === undefined) return false;
  if (removalKindOf(spell.oracleText) !== null) return bestRemovalTarget(view, spell, w) !== null;
  return view.battlefield.some((o) => isCreature(o) && o.controller !== view.viewer);
}

/** The step of the priority a card is cast in (lower first), or null when it is not cast now. */
function stepOf(
  t: CardTraits,
  view: GameView,
  id: ObjectId,
  behind: boolean,
  w: AgentWeights,
): number | null {
  if (t.wipe && !t.creature && behind) return 0;
  if (t.removal && hasAim(view, id, w)) return 1;
  if (t.creature) return 2;
  return null;
}

/** The land or spell the active seat plays now in its main phase (see the module comment), or null to pass. */
function castNow(
  state: GameState,
  d: PriorityDecision,
  view: () => GameView,
  w: AgentWeights,
): Action | null {
  if (state.turn.activeSeat !== d.seat || state.stack.length > 0) return null;
  if (!MAIN.has(state.turn.step)) return null;
  const land = d.options.find((o) => o.kind === 'playLand' && o.face === undefined);
  if (land !== undefined && state.turn.step === 'precombatMain') return land;
  const casts = d.options.filter(
    (o): o is Cast =>
      o.kind === 'castSpell' &&
      o.alternative === undefined &&
      o.face === undefined &&
      o.permanentType === undefined,
  );
  const known = casts.flatMap((o) => {
    const t = supportedTraits(state, o.object);
    return t === null || !(t.wipe || t.removal || t.creature) ? [] : [{ o, t }];
  });
  if (known.length === 0) return null;
  const v = view();
  const behind = boardOf(v, d.seat, false, w) > boardOf(v, d.seat, true, w);
  const ranked = known.flatMap(({ o, t }) => {
    const step = stepOf(t, v, o.object, behind, w);
    return step === null ? [] : [{ o, step, cost: t.manaValue }];
  });
  ranked.sort(
    (a, b) =>
      a.step - b.step ||
      b.cost - a.cost ||
      a.o.object.length - b.o.object.length ||
      (a.o.object < b.o.object ? -1 : a.o.object > b.o.object ? 1 : 0),
  );
  const pick = ranked[0];
  return pick === undefined ? null : { kind: 'castSpell', object: pick.o.object };
}

/** The agent's own removal pick for a removal spell's targets, from the caster's seat; null for the default. */
function aimRemoval(view: GameView, d: TargetsDecision, w: AgentWeights): Action | null {
  if (
    d.forTrigger === true ||
    d.forCopy === true ||
    d.forChange === true ||
    d.forActivator !== undefined
  ) {
    return null;
  }
  const source = findObject(view, d.source);
  if (source === undefined) return null;
  const pick = chooseRemovalTargets(view, source, d.specs, w);
  return pick === null
    ? null
    : affordableAnswer(d, { kind: 'chooseTargets', targets: pick.targets });
}

/** The casting rule of the other seats in the ranking's play-outs (see the module comment). */
export function theirCasts(weights: AgentWeights): TheirChoice {
  return (state, d, view) => {
    if (d.kind === 'priority') return castNow(state, d, view, weights);
    if (d.kind === 'targets') return aimRemoval(view(), d, weights);
    return null;
  };
}
