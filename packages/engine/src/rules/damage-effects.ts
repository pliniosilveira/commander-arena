/**
 * The effects that deal damage as a spell or ability resolves (CR 120, 608.2): `dealDamage` (to players and permanents, with "excess damage
 * is dealt to that creature's controller instead"), `dealDividedDamage` (the shares of a divided spell) and the question that any damage
 * event may ask (CR 616.1, D-191).
 *
 * The damage of one instruction is simulated from the state the instruction began with, event after event, with the answers given so far
 * (`ResolutionContext.damageAnswers`). When an event needs one more answer the instruction returns the question and stays at the head of the
 * queue, with nothing dealt and no trigger collected, so a pause is invisible to the rest of the engine; the answer is added and the same
 * instruction runs again, to the next question or to the end.
 */

import type { Effect, ObjectSelector, PlayerSelector } from '../ast/types';
import type { ObjectId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf } from '../state/ops';
import type {
  ChosenTarget,
  GameObject,
  GameState,
  ResolutionContext,
  ThisWayCounts,
} from '../state/types';
import { pickRandom } from './attack-random-opponent';
import { controllerOf } from './control';
import { asOneEvent } from './counter-together';
import {
  dealDamageAsking,
  dealDamageWithExcess,
  excessDamageTo,
  gainTalliedLife,
  lifelinkTally,
  sourceHasDeathtouch,
} from './damage';
import type { Asked, OrderFlow } from './damage-order';
import { attackedTarget } from './defending';
import { derive } from './derive';
import type { DestroyAsked } from './destroy-replacement';
import { amountOf, PLAYER_ONLY_KINDS } from './effect-support';
import { abilitiesHaveKeyword } from './keywords';
import { turnUpMasked } from './masked';
import { countMatching, resolveObjects, resolvePlayers, type SelectContext } from './select';
import { orderForShields } from './shield-contest';
import { done, type StepOutcome } from './step-outcome';
import type { TokensAsked } from './token-replacement';

/** The instruction asks: nothing it did so far is kept (it will run again from the same state with the answer). */
export const asking = (
  state: GameState,
  question: Asked | TokensAsked | DestroyAsked,
): StepOutcome => ({
  state,
  events: [],
  front: [],
  needs: question.decision,
});

/**
 * "Deals N damage to ..." (CR 120.3, 701.14): the effect `dealDamage` as the instruction runs. With `unpreventable` (CR 615.12) no prevention applies to the damage it deals: the turn
 * says damage can't be prevented while this instruction runs, and no longer (a question it asks runs it again, with the same).
 */
export function runDealDamage(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'dealDamage' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  // Illusionary Mask (CR 614.1): a creature it cast face down that deals or is dealt this damage is turned face up before any amount is read from it.
  const dealers = [
    ...(effect.from === undefined ? [] : resolveObjects(state, effect.from, ctx, targets)),
    ...(PLAYER_ONLY_KINDS.includes(effect.to.kind) ||
    effect.to.kind === 'attackedBy' ||
    effect.to.kind === 'triggerDamagedRecipient'
      ? []
      : resolveObjects(state, effect.to as ObjectSelector, ctx, targets)),
  ];
  return withTurnedUp(state, dealers, (s) => dealDamageEffect(s, res, effect, ctx, targets, flow));
}

/** Runs `run` with the face-down creatures of `ids` that Illusionary Mask cast turned face up first; a question is asked from the state before, so the turn-up happens again. */
function withTurnedUp(
  state: GameState,
  ids: readonly ObjectId[],
  run: (state: GameState) => StepOutcome,
): StepOutcome {
  const unmasked = turnUpMasked(state, ids);
  if (unmasked.events.length === 0) return run(state);
  const outcome = run(unmasked.state);
  return outcome.needs !== null
    ? { ...outcome, state }
    : { ...outcome, events: [...unmasked.events, ...outcome.events] };
}

function dealDamageEffect(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'dealDamage' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  if (effect.unpreventable !== true || state.turn.damageUnpreventable === true) {
    return dealPlainDamage(state, res, effect, ctx, targets, flow);
  }
  const marked = { ...state, turn: { ...state.turn, damageUnpreventable: true as const } };
  const outcome = dealPlainDamage(marked, res, effect, ctx, targets, flow);
  const { damageUnpreventable: _gone, ...turn } = outcome.state.turn;
  return { ...outcome, state: { ...outcome.state, turn } };
}

function dealPlainDamage(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'dealDamage' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  // CR 402.1: "equal to the number of cards in that player's hand" is each recipient's own hand size (`validateCard` allows it only for damage to players).
  const perHand =
    typeof effect.amount === 'object' && effect.amount.kind === 'cardsInHandOfAffected';
  // CR 109.4: "the number of nonbasic lands that player controls" is each recipient's own count, taken before any of the damage is dealt.
  const perBoard =
    typeof effect.amount === 'object' && effect.amount.kind === 'permanentsOfAffected'
      ? effect.amount
      : null;
  const perRecipient = perHand || perBoard !== null;
  let amount = perRecipient ? 0 : amountOf(state, effect.amount, ctx, targets);
  if (!perRecipient && amount <= 0) return done(state);
  // CR 120.3, 701.14 (D-131): the damage is dealt by the spell or ability, or by the creature `from` names ("Target
  // creature you control deals damage equal to its power ..."). A creature that is no longer a legal target, or no
  // longer known, deals none (CR 608.2b); one that left since is read from last-known information (CR 113.7a).
  const damageSource =
    effect.from === undefined ? res.source : resolveObjects(state, effect.from, ctx, targets)[0];
  if (damageSource === undefined) return done(state);
  // CR 115.4: "any target" can be a player or an object, so a `target` selector resolves both
  // ways; only the kind the player chose matches.
  if (effect.to.kind === 'attackedBy') {
    // CR 508.1b (D-139): "the player or planeswalker it's attacking": the attack target of the creature the reference names.
    const attacker = resolveObjects(state, effect.to.of, ctx, targets)[0];
    const entry = state.combat?.attackers.find((a) => a.object === attacker);
    // CR 506.4c (D-200): a creature whose planeswalker was removed from combat attacks no player or planeswalker.
    const target = entry === undefined ? null : attackedTarget(state, entry);
    if (target === null) return done(state);
    const to: DamageRecipient =
      target.kind === 'player'
        ? { kind: 'player', seat: target.seat }
        : { kind: 'object', id: target.object };
    const r = dealDamageAsking(state, damageSource, to, amount, false, flow);
    return r.kind === 'asked' ? asking(state, r) : done(r.state, r.events);
  }
  if (effect.to.kind === 'triggerDamagedRecipient') {
    // CR 120.2, 603.2, 608.2b (Ghyrson Starn): "that permanent or player": whatever the damage that caused the trigger was dealt to. A permanent that has left the battlefield, or a
    // player who has left the game, is dealt nothing.
    const player = ctx.triggerPlayer;
    const object = ctx.triggerSubject;
    const to: DamageRecipient | null =
      object !== undefined
        ? state.objects[object]?.zone === 'battlefield'
          ? { kind: 'object', id: object }
          : null
        : player !== undefined && !getSeat(state, player).hasLost
          ? { kind: 'player', seat: player }
          : null;
    if (to === null) return done(state);
    const r = dealDamageAsking(state, damageSource, to, amount, false, flow);
    return r.kind === 'asked' ? asking(state, r) : done(r.state, r.events);
  }
  const kind = effect.to.kind;
  const playerOnly = PLAYER_ONLY_KINDS.includes(kind);
  // The selector kinds are shared between object and player selectors only for `target`.
  let seats =
    playerOnly || kind === 'target'
      ? resolvePlayers(state, effect.to as PlayerSelector, ctx, targets)
      : [];
  // Alexander, Ship's Fool (CR 101.4, 120.3): "to a random opponent": one of the opponents still in the game, picked by the seeded generator as the effect runs. A damage instruction
  // that asks about a replacement effect runs again from the state before the pick, so it picks the same player again.
  let rolled = state;
  if (effect.randomOpponent === true) {
    const opponents = opponentsOf(state, res.controller);
    if (opponents.length === 0) return done(state);
    const [one, rng] = pickRandom(opponents, state.rng);
    rolled = { ...state, rng };
    seats = [one];
  }
  const objects = playerOnly
    ? []
    : resolveObjects(state, effect.to as ObjectSelector, ctx, targets);
  // Fireball (CR 608.2b, 107.1a): "X damage divided evenly, rounded down, among any number of targets": divided as the spell resolves, among the targets still legal then, each
  // given the same share, rounded down (no choice, so nothing was divided as it was cast).
  if (effect.dividedEvenly === true) {
    const recipients = seats.length + objects.length;
    amount = recipients === 0 ? 0 : Math.floor(amount / recipients);
    if (amount <= 0) return done(state);
  }
  let next = rolled;
  const events: GameEvent[] = [];
  // CR 702.15b, 702.15e, 608.2: the damage of the instruction is dealt at the same time by one source, so lifelink gains the total in one event, after all of it.
  const tally = lifelinkTally();
  // The counts are of the board as the effect starts: damage dealt to one player does not change another's (CR 608.2h, 704.3).
  const counts = new Map(
    perBoard === null
      ? []
      : seats.map((seat) => [
          seat,
          (perBoard.factor ?? 1) *
            countMatching(
              state,
              { ...perBoard.filter, controller: 'you' },
              { controller: seat, source: res.source },
            ),
        ]),
  );
  for (const seat of seats) {
    const dealt = perHand
      ? (next.seats[seat]?.hand.length ?? 0)
      : perBoard !== null
        ? (counts.get(seat) ?? 0)
        : amount;
    if (dealt <= 0) continue;
    const r = dealDamageAsking(
      next,
      damageSource,
      { kind: 'player', seat },
      dealt,
      false,
      flow,
      tally,
    );
    if (r.kind === 'asked') return asking(state, r);
    next = r.state;
    events.push(...r.events);
  }
  // CR 702.19b, 120.3 (D-145): "If the creature you control has trample, excess damage is dealt to that creature's controller
  // instead", read as the damage is dealt (a creature that left is read as it last was, CR 113.7a).
  const tramples =
    effect.trampleExcess === true &&
    abilitiesHaveKeyword(
      state.objects[damageSource] === undefined
        ? (state.lki[damageSource]?.abilities ?? [])
        : derive(state, state.objects[damageSource] as GameObject).abilities,
      'trample',
    );
  let excess = 0;
  for (const id of objects) {
    const recipient = next.objects[id];
    const isCreature =
      recipient !== undefined && derive(next, recipient).types.includes('creature');
    const r =
      tramples && recipient !== undefined && isCreature
        ? dealDamageWithExcess(next, damageSource, recipient, amount, flow, tally)
        : dealDamageAsking(next, damageSource, { kind: 'object', id }, amount, false, flow, tally);
    if (r.kind === 'asked') return asking(state, r);
    // CR 120.10 (issue 144): what was dealt to the permanent beyond lethal damage (beyond the loyalty of a planeswalker), as it stood before the damage.
    if (recipient !== undefined) {
      const dealtToIt = r.events.reduce(
        (n, e) =>
          e.kind === 'damageDealt' && e.to.kind === 'object' && e.to.id === id ? n + e.amount : n,
        0,
      );
      excess += excessDamageTo(next, recipient, dealtToIt, sourceHasDeathtouch(next, damageSource));
    }
    next = r.state;
    events.push(...r.events);
  }
  const gained = gainTalliedLife(next, tally, flow);
  if (gained.kind === 'asked') return asking(state, gained);
  next = gained.state;
  events.push(...gained.events);
  const thisWay = damageThisWay(events, excess);
  return {
    ...done(next, events),
    ...(thisWay === undefined ? {} : { thisWay }),
    // CR 608.2c: "you may have it deal damage to target creature. If you do, ...": doing it is carrying the instruction out on a recipient, even if prevention stops the damage.
    ...(seats.length + objects.length > 0 ? { performed: 1 } : {}),
  };
}

/**
 * What the damage events of one instruction did, for "the damage dealt this way" and "each creature dealt damage this way": nothing when none was really dealt (prevented damage is
 * not dealt, CR 615.6, 120.3). `excess` is the damage dealt beyond lethal (CR 120.10), left out when the instruction does not count it.
 */
function damageThisWay(events: readonly GameEvent[], excess: number): ThisWayCounts | undefined {
  // Issue 159: "you gain life equal to the damage dealt this way" reads the damage that was dealt, after prevention (CR 615.6).
  const dealt = events.reduce((n, e) => (e.kind === 'damageDealt' ? n + e.amount : n), 0);
  if (dealt <= 0) return undefined;
  // CR 120.3, 608.2c (Chandra, Fire of Kaladesh): "each player dealt damage this way": the players the damage was really dealt to, after prevention.
  const damagedPlayers = [
    ...new Set(
      events.flatMap((e) =>
        e.kind === 'damageDealt' && e.to.kind === 'player' && e.amount > 0 ? [e.to.seat] : [],
      ),
    ),
  ];
  // CR 120.3, 608.2c (Shellshock): "for each creature dealt damage this way": the objects the damage was really dealt to, each once, after prevention.
  const damagedObjectIds = [
    ...new Set(
      events.flatMap((e) =>
        e.kind === 'damageDealt' && e.to.kind === 'object' && e.amount > 0 ? [e.to.id] : [],
      ),
    ),
  ];
  const damagedObjects = damagedObjectIds.length;
  return {
    damageDealt: dealt,
    ...(damagedObjects > 0 ? { objectsDamaged: damagedObjects, damagedObjectIds } : {}),
    ...(excess > 0 ? { excessDamageDealt: excess } : {}),
    ...(damagedPlayers.length > 0 ? { damagedPlayers } : {}),
  };
}

/**
 * "Each creature deals damage to itself equal to its power" (CR 120.2b, 120.3, 608.2h; Lorehold group 1): every object the selector names on the battlefield is the source and the recipient
 * of one damage event of its own, as much as its power was as the effect began. All the powers are read first, from the state the instruction began with, so no damage dealt by an
 * earlier object of the list changes what a later one deals. An object with power 0 or less deals none (CR 120.8). Like every damage instruction it returns the question of a
 * replacement effect (CR 616.1) with nothing dealt, and runs again with the answer.
 */
export function runDealDamageToSelf(
  state: GameState,
  effect: Extract<Effect, { kind: 'dealDamageToSelf' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  return withTurnedUp(state, resolveObjects(state, effect.objects, ctx, targets), (s) =>
    dealDamageToSelfEach(s, effect, ctx, targets, flow),
  );
}

function dealDamageToSelfEach(
  state: GameState,
  effect: Extract<Effect, { kind: 'dealDamageToSelf' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  const sources = resolveObjects(state, effect.objects, ctx, targets).flatMap((id) => {
    const obj = state.objects[id];
    if (obj?.zone !== 'battlefield') return [];
    const power = derive(state, obj).power;
    return power === null || power <= 0 ? [] : [{ id, power }];
  });
  let next = state;
  const events: GameEvent[] = [];
  for (const { id, power } of sources) {
    const r = dealDamageAsking(next, id, { kind: 'object', id }, power, false, flow);
    if (r.kind === 'asked') return asking(state, r);
    next = r.state;
    events.push(...r.events);
  }
  return done(next, asOneEvent(events));
}

/** The power of a permanent as the instruction began (a permanent that is gone or has no power: 0). */
function powerOf(state: GameState, id: ObjectId): number {
  const obj = state.objects[id];
  return obj === undefined ? 0 : (derive(state, obj).power ?? 0);
}

/**
 * "Each Dragon you control deals 1 damage to that creature" (CR 120.3; Sarkhan the Masterless): every source the selector names that is on the battlefield deals `amount` damage to each
 * object `to` names, as a damage event of its own. Like every damage instruction it returns the question of a replacement effect (CR 616.1) and runs again with the answer.
 */
export function runDealDamageFromEach(
  state: GameState,
  effect: Extract<Effect, { kind: 'dealDamageFromEach' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  const dealers = [
    ...resolveObjects(state, effect.sources, ctx, targets),
    ...(effect.to.kind === 'chosenPlayer' ? [] : resolveObjects(state, effect.to, ctx, targets)),
  ];
  return withTurnedUp(state, dealers, (s) => dealDamageFromEachOne(s, effect, ctx, targets, flow));
}

function dealDamageFromEachOne(
  state: GameState,
  effect: Extract<Effect, { kind: 'dealDamageFromEach' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  const sources = resolveObjects(state, effect.sources, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  const recipients =
    effect.to.kind === 'chosenPlayer'
      ? resolvePlayers(state, effect.to, ctx, targets).map(
          (seat) => ({ kind: 'player', seat }) as const,
        )
      : resolveObjects(state, effect.to, ctx, targets).map(
          (id) => ({ kind: 'object', id }) as const,
        );
  let next = state;
  const events: GameEvent[] = [];
  // CR 702.15b, 702.15e: each source with lifelink gains its controller life once, for all it deals to the recipients at the same time.
  const tally = lifelinkTally();
  // CR 608.2h, 120.8 (The Bears of Littjara): "equal to its power" is read for every source before any damage is dealt; a source with power 0 or less deals none.
  const batch = sources.flatMap((source) => {
    const amount = effect.amount === 'power' ? powerOf(state, source) : effect.amount;
    return amount <= 0 ? [] : recipients.map((to) => ({ source, to, amount }));
  });
  // CR 615.7: the sources deal their damage at the same time, so a shielded creature's controller chooses which damage the shield prevents.
  const ordered = orderForShields(state, batch, false, flow);
  if (ordered.kind === 'asked') return asking(state, ordered);
  for (const { source, to, amount } of ordered.batch) {
    if (to.kind === 'object' && next.objects[to.id]?.zone !== 'battlefield') continue;
    const r = dealDamageAsking(next, source, to, amount, false, flow, tally);
    if (r.kind === 'asked') return asking(state, r);
    next = r.state;
    events.push(...r.events);
  }
  const gained = gainTalliedLife(next, tally, flow);
  if (gained.kind === 'asked') return asking(state, gained);
  return done(gained.state, [...asOneEvent(events), ...gained.events]);
}

/**
 * "Each creature deals 1 damage to its controller" (CR 120.3, 109.4, 608.2h; issue 279, Rakdos Charm): every object the selector names on the battlefield is the source of one
 * damage event of its own to the player who controls it, the controllers read from the state the instruction began with (so a change of control in the middle of the list changes
 * nothing). Like every damage instruction it returns the question of a replacement effect (CR 616.1) with nothing dealt, and runs again with the answer.
 */
export function runDealDamageToController(
  state: GameState,
  effect: Extract<Effect, { kind: 'dealDamageToController' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  const amount = amountOf(state, effect.amount, ctx, targets);
  if (amount <= 0) return done(state);
  const sources = resolveObjects(state, effect.objects, ctx, targets).flatMap((id) => {
    const obj = state.objects[id];
    return obj?.zone === 'battlefield' ? [{ id, seat: controllerOf(state, obj) }] : [];
  });
  let next = state;
  const events: GameEvent[] = [];
  for (const { id, seat } of sources) {
    const r = dealDamageAsking(next, id, { kind: 'player', seat }, amount, false, flow);
    if (r.kind === 'asked') return asking(state, r);
    next = r.state;
    events.push(...r.events);
  }
  return done(next, asOneEvent(events));
}

/** The shares of a divided spell (CR 601.2d, 608.2b, D-145): each target still legal is dealt the share the caster gave it, by the spell. */
export function runDealDividedDamage(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'dealDividedDamage' }>,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  // A target that became illegal gets nothing, and its share goes to nobody else.
  let after = state;
  const events: GameEvent[] = [];
  // CR 702.15b, 702.15e: the shares are dealt at the same time by the one spell, so lifelink gains their total in one event.
  const tally = lifelinkTally();
  for (const t of targets) {
    if (t.specId !== effect.to.id || t.share === undefined) continue;
    const r = dealDamageAsking(
      after,
      res.source,
      t.kind === 'player' ? { kind: 'player', seat: t.seat } : { kind: 'object', id: t.id },
      t.share,
      false,
      flow,
      tally,
    );
    if (r.kind === 'asked') return asking(state, r);
    after = r.state;
    events.push(...r.events);
  }
  const gained = gainTalliedLife(after, tally, flow);
  if (gained.kind === 'asked') return asking(state, gained);
  const all = [...events, ...gained.events];
  // CR 120.3, 608.2c (Ghired's Belligerence): "a creature dealt damage this way" reads the shares really dealt, after prevention.
  const thisWay = damageThisWay(all, 0);
  return { ...done(gained.state, all), ...(thisWay === undefined ? {} : { thisWay }) };
}
