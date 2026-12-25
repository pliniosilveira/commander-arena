// The play detector of the blunder rate: a play that only cost something. The agent casts a spell, activates an
// ability or plays a land; the play is carried through the engine until the stack is empty again (the agent answers
// its own targets, modes and payments, every other seat passes), and the position after is compared with the position
// before. The play is 'self-harm' when the agent lost a card, a permanent or life and NOTHING else changed anywhere:
// no opponent lost or had anything changed, the agent gained no permanent, card, life, counter or lasting effect.
// Passing was then strictly better. Examples: a removal spell aimed at the agent's own creature, a land that leaves
// again when it enters with nothing to return.
//
// The comparison reads the whole game state, not a list of good outcomes, so it errs one way only: anything it does
// not know how to read as "nothing" counts as something, and the play is not called a blunder. In particular:
// - damage that stays on a permanent counts as something, so a fight that only loses the agent's creature is not
//   found while the other creature keeps the damage;
// - a spell that hits a poor target still hits a target: which target was best is a judgment, and none is made here.
// Mana spent and permanents tapped for it are the cost of any play and are not counted as a loss.

import {
  type Action,
  type GameObject,
  type GameState,
  getView,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, quietStep, step } from './combat-table.ts';
import { DEFAULT_STEPS, type Decide } from './detectors.ts';

export interface HarmFinding {
  /**
   * pass: the agent did nothing. fine: the play changed something besides costing the agent. self-harm: it only cost
   * the agent. wasted (`wasted-play.ts`): the turn ended the same without it. undecided: the play could not be
   * carried through.
   */
  readonly kind: 'pass' | 'fine' | 'self-harm' | 'wasted' | 'undecided';
  /** For 'self-harm' and 'wasted': what the agent lost, in words. */
  readonly lost?: readonly string[];
  /** For 'undecided': what stopped the proof, in words. */
  readonly why?: string;
}

/** The answers of the agent in one play before the detector gives up. */
export const MAX_PLAY_ACTIONS = 80;

/** A mana ability (CR 605): it uses no stack, and the play it pays for is what is judged. */
export const isMana = (action: Action): boolean => action.kind === 'activateAbility';

/** The position once the agent's play has resolved: the stack is empty and the agent would act again. */
async function carryOut(
  from: GameState,
  seat: SeatId,
  decide: Decide,
  budget: Budget,
): Promise<{ state: GameState; played: Action | null } | null> {
  const { number: turn, step: at } = from.turn;
  let state: GameState | null = from;
  let played: Action | null = null;
  for (let i = 0; state !== null && i < MAX_PLAY_ACTIONS; i += 1) {
    if (state.result !== null || state.turn.number !== turn || state.turn.step !== at)
      return { state, played };
    const d = state.pending;
    if (d === null) return null;
    if (d.seat !== seat) {
      state = quietStep(state, budget);
      continue;
    }
    const idle = d.kind === 'priority' && state.stack.length === 0;
    if (idle && played !== null) return { state, played };
    const action = await decide(state, seat);
    if (idle && action.kind === 'pass') return { state, played };
    if (d.kind === 'priority' && action.kind !== 'pass' && !isMana(action)) played = action;
    state = step(state, seat, action, budget);
  }
  return null;
}

const json = (value: unknown): string => JSON.stringify(value);

/** The cards of the objects `ids` (an object without a card, a token, by its own id). */
const cardsOf = (state: GameState, ids: readonly ObjectId[]): string[] =>
  ids.map((id) => state.objects[id]?.card ?? id);

/** A permanent as the comparison reads it: everything but what a cost changes (tapped) and when it was last touched. */
function permanent(o: GameObject | undefined): string {
  if (o === undefined) return '';
  const { tapped: _tapped, timestamp: _timestamp, ...rest } = o;
  return json(rest);
}

/** What `state` holds outside the agent's own cards: any difference here means the play did something. */
function world(state: GameState, me: SeatId, mine: ReadonlySet<ObjectId>): string {
  const others = state.seats
    .filter((s) => s.id !== me)
    .map((s) => [
      s.id,
      s.life,
      s.poison,
      // By card, not by object: a card that moves is a new object (CR 400.7), and two lines of play number them differently.
      cardsOf(state, s.hand),
      cardsOf(state, s.library),
      cardsOf(state, s.graveyard),
      cardsOf(state, s.command),
      s.hasLost,
    ]);
  const theirs = state.battlefield
    .filter((id) => !mine.has(id))
    .map((id) => {
      const o = state.objects[id];
      // A permanent of another player: tapping it is an effect, so `tapped` stays in.
      return o === undefined ? id : json({ ...o, timestamp: 0 });
    });
  const self = state.seats.find((s) => s.id === me);
  return json([
    others,
    theirs,
    state.monarch,
    state.initiative,
    state.dayNight,
    state.extraTurns,
    state.turnOrderReversed,
    state.phased,
    state.commanderDamage,
    state.continuousEffects,
    state.delayedTriggers.length,
    state.exileReturns.length,
    state.exile.length,
    state.result,
    self === undefined
      ? null
      : [
          self.poison,
          self.library,
          self.command,
          self.energy,
          self.experience,
          self.rad,
          self.speed,
          self.ring,
          self.dungeon,
          self.citysBlessing,
          self.turnsToSkip,
        ],
  ]);
}

/** Did the play only cost the agent? `before` is the position of the play, `after` the one once it resolved. */
export function onlyCost(before: GameState, after: GameState, me: SeatId): string[] | null {
  const view = getView(before, me);
  const mine = new Set(view.battlefield.filter((o) => o.controller === me).map((o) => o.id));
  const mineAfter = new Set(
    getView(after, me)
      .battlefield.filter((o) => o.controller === me)
      .map((o) => o.id),
  );
  const both = new Set([...mine, ...mineAfter]);
  if (world(before, me, both) !== world(after, me, both)) return null;
  const was = before.seats.find((s) => s.id === me);
  const is = after.seats.find((s) => s.id === me);
  if (was === undefined || is === undefined) return null;
  // A gain: a new permanent, a new card in hand, more life, a card back from the graveyard, a permanent that changed.
  if ([...mineAfter].some((id) => !mine.has(id))) return null;
  // A card that changes zone becomes a new object (CR 400.7), so hands and graveyards are compared by card.
  const handWas = cardsOf(before, was.hand);
  const handIs = cardsOf(after, is.hand);
  if (handIs.some((card) => !handWas.includes(card))) return null;
  if (is.life > was.life) return null;
  const graveyardIs = cardsOf(after, is.graveyard);
  if (cardsOf(before, was.graveyard).some((card) => !graveyardIs.includes(card))) return null;
  const kept = [...mine].filter((id) => mineAfter.has(id));
  if (kept.some((id) => permanent(before.objects[id]) !== permanent(after.objects[id])))
    return null;
  // What is left can only be a loss.
  const name = (id: ObjectId) => view.battlefield.find((o) => o.id === id)?.name ?? id;
  const hand = view.seats.find((s) => s.id === me)?.hand ?? [];
  const lost = [
    ...[...mine].filter((id) => !mineAfter.has(id)).map((id) => `${name(id)} left the battlefield`),
    ...was.hand
      .filter((_, i) => !handIs.includes(handWas[i] ?? ''))
      .map((id) => `${hand.find((o) => o.id === id)?.name ?? 'a card'} left the hand`),
    ...(is.life < was.life ? [`${was.life - is.life} life`] : []),
    // A land that is back in the hand cost nothing but the land play of the turn (CR 305.2).
    ...(is.landsPlayedThisTurn > was.landsPlayedThisTurn ? ['the land play of the turn'] : []),
  ];
  return lost.length === 0 ? null : lost;
}

/**
 * Judges what the agent does at a priority decision of `seat` with an empty stack. `decide` is asked from that
 * decision on, so the play judged is the agent's own, with its own targets and payments.
 */
export async function selfHarm(
  state: GameState,
  seat: SeatId,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<HarmFinding & { readonly played: Action | null }> {
  const d = state.pending;
  if (d?.kind !== 'priority' || d.seat !== seat || state.stack.length > 0)
    throw new Error(`seat ${seat} is not at priority with an empty stack`);
  const done = await carryOut(state, seat, decide, { steps });
  if (done === null) return { kind: 'undecided', played: null };
  if (done.played === null) return { kind: 'pass', played: null };
  const lost = onlyCost(state, done.state, seat);
  return lost === null
    ? { kind: 'fine', played: done.played }
    : { kind: 'self-harm', lost, played: done.played };
}
