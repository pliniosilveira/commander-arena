/**
 * Dealing damage (CR 120). One function for every damage event, so spells and combat agree.
 *
 * Results of damage (CR 120.3): a player loses that much life, or, from a source with infect, gets that
 * many poison counters (CR 120.3a, 120.3b, 702.90b); a planeswalker loses that many loyalty counters; a
 * battle loses that many defense counters; a creature has the damage marked on it, or, from a source
 * with wither or infect, gets that many -1/-1 counters (CR 120.3d, 120.3e, 702.80a, 702.90c). Combat
 * damage dealt to a player by a creature with toxic also gives that player poison counters (CR 120.3g,
 * 702.164c). Damage from a source with lifelink also gains its controller that much life (CR 120.3f,
 * 702.15b): one life gain event for each source of a batch dealt at the same time (CR 702.15e, `LifelinkTally`). Combat damage a commander deals to a player is tracked for the 21-damage rule
 * (CR 903.10a, 704.6c). Deathtouch is remembered on the creature for CR 704.5h. The prevention effects (CR 615) and the redirection
 * effects (CR 614.9) take their part first, in the order of `damage-order.ts` (CR 616.1): the damage is then dealt to the recipient they leave.
 */

import type { Ability } from '../ast/types';
import { type CardType, COLORS, type Subtype } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy, patchObject, seatsInOrder } from '../state/ops';
import type { GameObject, GameState, PendingTrigger } from '../state/types';
import { controllerOf } from './control';
import { gainControlOfEach } from './control-effects';
import { counterBonuses, counterCountOn } from './counter-bonus';
import { counterRemovalLocked } from './counter-lock';
import { counterBlocked, counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { asOneEvent } from './counter-together';
import {
  type Asked,
  type OrderFlow,
  quietFlow,
  type ReflectRider,
  settleDamage,
  type TriggerRider,
} from './damage-order';
import { derive } from './derive';
import { allDamageHasWither, damageCantBePrevented } from './global-statics';
import { abilitiesHaveKeyword } from './keywords';
import { gainLife } from './life-gain';
import { lifeLossAfterReplacements } from './life-loss';
import { keepsOneLoyalty } from './loyalty-floor';
import { turnUpMasked } from './masked';
import { commanderCardOf } from './melded';
import { millCards } from './mill';
import { givePoisonCounters } from './player-counters';
import { lifeLossIsLocked, lifeLostToDamage } from './player-lock';
import { damageCausesNoLifeLoss, playerHasProtectionFrom } from './player-protection';
import { damageSourceMatches } from './prevention';
import { hasProtectionFrom } from './protection';
import { gainRadCounters } from './rad';
import { REFLEXIVE_TRIGGER } from './reflexive-trigger';
import { commanderDamageKey } from './sba';
import { shuffleIntoOwnersLibrary } from './shuffle-recipient';
import { createTokens } from './tokens';

interface SourceInfo {
  readonly controller: SeatId;
  readonly deathtouch: boolean;
  readonly lifelink: boolean;
  /** Infect (CR 702.90): poison counters instead of life loss, -1/-1 counters instead of marked damage. */
  readonly infect: boolean;
  /** Wither (CR 702.80a): -1/-1 counters instead of marked damage on a creature. */
  readonly wither: boolean;
  /** The creature's total toxic value (CR 702.164b): the sum of its toxic N values. */
  readonly toxic: number;
  /** The commander card, when the source is a commander (CR 903.10a). */
  readonly commanderCard: string | null;
}

/** CR 702.164b: a creature's total toxic value is the sum of the N values of its toxic abilities. */
function toxicValue(abilities: readonly Ability[]): number {
  let total = 0;
  for (const a of abilities)
    if (a.kind === 'keyword' && a.keyword.kind === 'toxic') total += a.keyword.count;
  return total;
}

/**
 * D-475: the card types and subtypes the source of damage has now, or had as it last existed if it has left (CR 113.7a), for the turn log of combat damage
 * to players ("if a player was dealt combat damage by a Zombie this turn").
 */
function sourceTypesOf(
  state: GameState,
  source: ObjectId,
): { readonly types: readonly CardType[]; readonly subtypes: readonly Subtype[] } {
  const live = state.objects[source];
  if (live !== undefined) {
    const d = derive(state, live);
    return { types: d.types, subtypes: d.subtypes };
  }
  const c = state.lki[source]?.characteristics;
  return { types: c?.types ?? [], subtypes: c?.subtypes ?? [] };
}

/** The name the source has now, or had as it last existed if it has left (CR 113.7a); null when nothing is known of it. */
function sourceNameOf(state: GameState, source: ObjectId): string | null {
  const live = state.objects[source];
  if (live !== undefined) return derive(state, live).name;
  return state.lki[source]?.characteristics.name ?? null;
}

/** The source as it is now, or as it last existed if it has left (CR 113.7a, 608.2h). */
function sourceInfo(state: GameState, source: ObjectId): SourceInfo | null {
  const live = state.objects[source];
  const obj = live ?? state.lki[source]?.object;
  if (!obj) return null;
  const abilities = live ? derive(state, live).abilities : (state.lki[source]?.abilities ?? []);
  return {
    controller: controllerOf(state, obj),
    deathtouch: abilitiesHaveKeyword(abilities, 'deathtouch'),
    lifelink: abilitiesHaveKeyword(abilities, 'lifelink'),
    infect: abilitiesHaveKeyword(abilities, 'infect'),
    // CR 702.80a, 120.3d: a source has wither, or "all damage is dealt as though its source had wither" (`damageAsThoughWither`).
    wither: abilitiesHaveKeyword(abilities, 'wither') || allDamageHasWither(state),
    toxic: toxicValue(abilities),
    // CR 903.3b (D-277): a melded permanent one of whose cards is a commander is that commander.
    commanderCard: commanderCardOf(state, obj),
  };
}

/**
 * Damage that is lethal to a creature (CR 120.6, 702.2c): its toughness less the damage marked on it, 0 when that is already lethal;
 * from a source with deathtouch any damage above 0 is lethal, so 1 while it has any toughness left. The amount trample and "excess
 * damage" count (CR 702.19b), not what abilities or effects might change.
 */
export function lethalDamageTo(
  state: GameState,
  creature: GameObject,
  deathtouch: boolean,
): number {
  const toughness = derive(state, creature).toughness ?? 0;
  const remaining = Math.max(0, toughness - creature.damage);
  return deathtouch && remaining > 0 ? 1 : remaining;
}

/**
 * The excess damage (CR 120.10) of `dealt` damage a source dealt to `recipient` as it was before the damage: for a creature what is more than lethal damage (CR 120.6, 702.2c:
 * any damage above 0 is lethal from a source with deathtouch), for a planeswalker what is more than its loyalty; for a permanent that is both, the greater of the two. 0 for any
 * other permanent. `before` is the state before the damage was dealt.
 */
export function excessDamageTo(
  before: GameState,
  recipient: GameObject,
  dealt: number,
  deathtouch: boolean,
): number {
  if (dealt <= 0) return 0;
  const types = derive(before, recipient).types;
  const overCreature = types.includes('creature')
    ? dealt - lethalDamageTo(before, recipient, deathtouch)
    : 0;
  const overWalker = types.includes('planeswalker') ? dealt - (recipient.counters.loyalty ?? 0) : 0;
  return Math.max(0, overCreature, overWalker);
}

/** Whether the source of the damage has deathtouch as it is dealt (a source that left is read as it last was, CR 113.7a). */
export function sourceHasDeathtouch(state: GameState, source: ObjectId): boolean {
  return sourceInfo(state, source)?.deathtouch === true;
}

/**
 * Who a `ReflectRider` damages (CR 615.5): the controller of the source of the prevented damage, as it last was when it has left (CR 113.7a), or, for `creatureOrController`, the source
 * itself when it was a creature (nothing when it has left the battlefield: it can no longer be dealt damage, CR 120.1).
 */
function reflectTarget(state: GameState, rider: ReflectRider): DamageRecipient | null {
  const info = sourceInfo(state, rider.source);
  if (info === null) return null;
  if (rider.reflect === 'creatureOrController') {
    if (sourceTypesOf(state, rider.source).types.includes('creature')) {
      return state.objects[rider.source]?.zone === 'battlefield'
        ? { kind: 'object', id: rider.source }
        : null;
    }
  }
  return getSeat(state, info.controller).hasLost ? null : { kind: 'player', seat: info.controller };
}

/**
 * The triggered ability of a `TriggerRider` (CR 603.12, 603.7d, 603.7e): controlled by the controller of the effect, with the spell or ability that made the shield as its source; "that
 * much" is the damage prevented and "that source's controller" the controller of the source of that damage as it is, or as it last was when it has left (CR 113.7a).
 */
function queuePreventedTrigger(state: GameState, rider: TriggerRider): GameState {
  const info = sourceInfo(state, rider.source);
  const pending: PendingTrigger = {
    source: rider.origin,
    controller: rider.controller,
    abilityIndex: -1,
    ability: { kind: 'triggered', trigger: REFLEXIVE_TRIGGER, effect: rider.whenPrevented },
    subject: null,
    ...(info === null ? {} : { player: info.controller }),
    damage: rider.count,
  };
  return { ...state, pendingTriggers: [...state.pendingTriggers, pending] };
}

/** Damage that was dealt: the state after it and what happened. */
export interface Dealt {
  readonly kind: 'dealt';
  readonly state: GameState;
  readonly events: GameEvent[];
}

/**
 * "Excess damage is dealt to that creature's controller instead" (D-145, CR 702.19b, 120.3): `source` deals `amount` to the creature
 * `target`: the lethal part to the creature and the rest to its controller, two damage events by the same source (a prevention effect,
 * lifelink and deathtouch apply to each). Whether the source has trample is the caller's question: this does the split. As every
 * damage event it may ask the affected player which prevention effect to apply first (`flow`, D-191); the answer is the question
 * returned, with nothing dealt.
 */
export function dealDamageWithExcess(
  input: GameState,
  source: ObjectId,
  target: GameObject,
  amount: number,
  flow: OrderFlow,
  tally?: LifelinkTally,
): Dealt | Asked {
  // CR 702.15b, 702.15e: the two events are dealt at the same time by one source, so lifelink gains the total once (unless the caller holds a wider batch).
  const held = tally ?? lifelinkTally();
  const deathtouch = sourceInfo(input, source)?.deathtouch === true;
  const lethal = lethalDamageTo(input, target, deathtouch);
  const toCreature = Math.min(amount, lethal);
  const first = dealDamageAsking(
    input,
    source,
    { kind: 'object', id: target.id },
    toCreature,
    false,
    flow,
    held,
  );
  if (first.kind === 'asked') return first;
  const second = dealDamageAsking(
    first.state,
    source,
    { kind: 'player', seat: controllerOf(input, target) },
    amount - lethal,
    false,
    flow,
    held,
  );
  if (second.kind === 'asked') return second;
  const events = [...first.events, ...second.events];
  if (tally !== undefined) return { kind: 'dealt', state: second.state, events };
  const gained = gainTalliedLife(second.state, held, flow);
  if (gained.kind === 'asked') return gained;
  return { kind: 'dealt', state: gained.state, events: [...events, ...gained.events] };
}

/**
 * The life that lifelink damage gains (CR 702.15b, 120.3f), held while damage dealt at the same time is dealt: the damage one source deals to several players or
 * permanents at once is one life gain event, of the total; each source is an event of its own (CR 702.15e, 119.9). One entry for each source, in the order the
 * sources first dealt damage, with the player it gains life for (its controller as it dealt the damage).
 */
export interface LifelinkTally {
  readonly gains: { readonly source: ObjectId; readonly controller: SeatId; amount: number }[];
  /** The permanents a prevention shuffles into their owners' libraries once the batch is dealt (CR 510.2, 615.5). */
  readonly shuffles: {
    readonly object: ObjectId;
    readonly commandZone: boolean;
    readonly by?: SeatId;
  }[];
  /** The preventions that have already taken their counter for this batch (CR 510.2): each takes one, however many sources. */
  readonly countersTaken: Set<string>;
}

/** An empty tally, for a batch of damage dealt at the same time. */
export const lifelinkTally = (): LifelinkTally => ({
  gains: [],
  shuffles: [],
  countersTaken: new Set(),
});

/** The life gain events of a batch once all its damage is dealt (CR 702.15b, 702.15e): one for each source in the tally, through `gainLife`, which may ask (CR 616.1). */
export function gainTalliedLife(
  input: GameState,
  tally: LifelinkTally,
  flow: OrderFlow,
): Dealt | Asked {
  let state = input;
  const events: GameEvent[] = [];
  for (const s of tally.shuffles) {
    const moved = shuffleIntoOwnersLibrary(state, s.object, s.commandZone, s.by);
    state = moved.state;
    events.push(...moved.events);
  }
  for (const gain of tally.gains) {
    const gained = gainLife(state, gain.controller, gain.amount, flow, gain.source);
    if (gained.kind === 'asked') return { kind: 'asked', decision: gained.decision };
    state = gained.state;
    events.push(...gained.events);
  }
  return { kind: 'dealt', state, events };
}

/** One damage event, with the default order of the prevention effects and no question (the rider of a mana ability, a test). */
export function dealDamage(
  input: GameState,
  source: ObjectId,
  to: DamageRecipient,
  wouldDeal: number,
  combat: boolean,
): { state: GameState; events: GameEvent[] } {
  const r = dealDamageAsking(input, source, to, wouldDeal, combat, quietFlow());
  if (r.kind === 'asked')
    throw new Error('A damage event asked a question with a flow that never asks');
  return { state: r.state, events: r.events };
}

/**
 * One damage event (CR 120.3), the one function for all damage. The prevention effects that apply are settled first (CR 616.1,
 * `damage-order.ts`): when their order matters the affected player is asked, through `flow`, and the question comes back with nothing
 * dealt; the caller keeps the answers and deals the same damage again.
 */
export function dealDamageAsking(
  input: GameState,
  source: ObjectId,
  wouldDealTo: DamageRecipient,
  wouldDeal: number,
  combat: boolean,
  flow: OrderFlow,
  tally?: LifelinkTally,
): Dealt | Asked {
  if (wouldDeal <= 0) return { kind: 'dealt', state: input, events: [] };
  // Illusionary Mask (CR 614.1): a creature it cast face down is turned face up before it deals or is dealt this damage, which the rest of the event then sees.
  const unmasked = turnUpMasked(
    input,
    wouldDealTo.kind === 'object' ? [source, wouldDealTo.id] : [source],
  );
  if (unmasked.events.length > 0) {
    const r = dealDamageAsking(unmasked.state, source, wouldDealTo, wouldDeal, combat, flow, tally);
    return r.kind === 'asked' ? r : { ...r, events: [...unmasked.events, ...r.events] };
  }
  // CR 702.16e (D-229): damage that would be dealt to a permanent with protection from a color (D-376: or a card type) of the source is prevented. It is applied before the
  // other prevention effects (CR 616.1: the affected player chooses the order; taking protection first keeps a shield for later and never costs them).
  // CR 615.12: with "damage can't be prevented" in play, protection prevents nothing.
  if (damageCantBePrevented(input, combat, source)) {
    // nothing is prevented
  } else if (wouldDealTo.kind === 'object') {
    const target = input.objects[wouldDealTo.id];
    if (target !== undefined && hasProtectionFrom(input, target, source)) {
      return { kind: 'dealt', state: input, events: [] };
    }
  } else if (playerHasProtectionFrom(input, wouldDealTo.seat, source)) {
    // CR 702.16e (D-376): the same for a player with protection from a card type of the source.
    return { kind: 'dealt', state: input, events: [] };
  }
  // CR 615.1, 615.6: prevention shields apply as the damage would be dealt; what they prevent never
  // happens, so none of the results below (life, marked damage, lifelink, commander damage) follow.
  // CR 614.9 (D-192): a redirection effect makes the recipient another one: everything below is then the result for that recipient (CR 120.3).
  const shielded = settleDamage(
    input,
    {
      source,
      to: wouldDealTo,
      amount: wouldDeal,
      combat,
      ...(tally === undefined ? {} : { countersTaken: tally.countersTaken }),
      counterLocked: counterRemovalLocked,
    },
    flow,
  );
  if (shielded.kind === 'asked') return shielded;
  for (const key of shielded.countersTaken) tally?.countersTaken.add(key);
  const amount = shielded.remaining;
  const to = shielded.to;
  // CR 615.5: the additional effect of a prevention effect happens as the damage is prevented ("for each 1 damage prevented this way, create a token").
  let made: { state: GameState; events: GameEvent[] } = { state: shielded.state, events: [] };
  for (const rider of shielded.riders) {
    if ('shuffle' in rider) {
      // CR 510.2, 615.5: with other damage dealt at once, the creature leaves after all of it is dealt.
      const by = sourceInfo(made.state, source)?.controller;
      if (tally !== undefined) {
        tally.shuffles.push({
          object: rider.shuffle,
          commandZone: rider.commandZone,
          ...(by === undefined ? {} : { by }),
        });
        continue;
      }
      const moved = shuffleIntoOwnersLibrary(made.state, rider.shuffle, rider.commandZone, by);
      made = { state: moved.state, events: [...made.events, ...moved.events] };
      continue;
    }
    if ('gainLife' in rider) {
      // CR 615.5, 119.9 (Chant of Vitu-Ghazi): "You gain life equal to the damage prevented this way": one life gain event as the damage is prevented.
      const gained = gainLife(made.state, rider.seat, rider.count, flow, rider.origin);
      if (gained.kind === 'asked') return { kind: 'asked', decision: gained.decision };
      made = { state: gained.state, events: [...made.events, ...gained.events] };
      continue;
    }
    if ('mill' in rider) {
      // CR 614.1a, 122.6 (Szadek): "put that many +1/+1 counters on ~": the permanent with the replacement, if it is still there.
      if (rider.counters !== undefined) {
        const fed = made.state.objects[rider.counters.object];
        if (fed?.zone === 'battlefield') {
          const put = putCountersOn(
            made.state,
            made.state,
            fed.id,
            rider.counters.kind,
            rider.count,
            controllerOf(made.state, fed),
            counterBlockers(made.state),
            counterBonuses(made.state),
          );
          made = { state: put.state, events: [...made.events, ...put.events] };
        }
      }
      // CR 614.1a, 701.17a, 120.3 (Undead Alchemist): the damage is not dealt; its amount is milled from the top of the damaged player's library instead.
      const milled = millCards(made.state, rider.seat, rider.count);
      made = {
        state: milled.state,
        events: [
          ...made.events,
          ...(rider.quiet === true
            ? []
            : [
                {
                  kind: 'damageMilled' as const,
                  source: rider.source,
                  seat: rider.seat,
                  amount: rider.count,
                  combat: rider.combat,
                },
              ]),
          ...milled.events,
        ],
      };
      continue;
    }
    if ('reflect' in rider) {
      // CR 615.5 (Comeuppance, Deflecting Palm): immediately after the prevention, the spell deals that much damage (not combat damage; the original source's keywords do not apply).
      const target = reflectTarget(made.state, rider);
      if (target === null) continue;
      const back = dealDamageAsking(made.state, rider.origin, target, rider.count, false, flow);
      if (back.kind === 'asked') return back;
      made = { state: back.state, events: [...made.events, ...back.events] };
      continue;
    }
    if ('whenPrevented' in rider) {
      // CR 603.12, 603.7d, 615.5 (New Way Forward): "When damage is prevented this way, ...": the triggered ability waits for the next time a player would receive priority (CR 603.3).
      made = { state: queuePreventedTrigger(made.state, rider), events: made.events };
      continue;
    }
    if ('removeCounters' in rider) {
      // CR 122.1, 122.1d (Bloatfly Swarm): "remove that many +1/+1 counters from it": as many as there are, up to the damage, unless they can't be removed.
      const obj = made.state.objects[rider.object];
      const had = obj?.counters[rider.counter] ?? 0;
      const removed =
        obj === undefined || counterRemovalLocked(made.state, obj, rider.counter)
          ? 0
          : Math.min(had, rider.count);
      if (obj === undefined || removed < 1) continue;
      const { [rider.counter]: _had, ...others } = obj.counters;
      made = {
        state: patchObject(made.state, obj.id, {
          counters: had > removed ? { ...others, [rider.counter]: had - removed } : others,
        }),
        events: [
          ...made.events,
          { kind: 'counterRemoved', object: obj.id, counter: rider.counter, count: removed },
        ],
      };
      if (rider.radEach !== true || rider.controller === undefined) continue;
      // CR 122.1i: "then give each player a rad counter for each +1/+1 counter removed this way": every player still in the game, each as the player who gets them.
      for (const seat of seatsInOrder(made.state, rider.controller)) {
        const got = gainRadCounters(made.state, seat, removed, rider.controller);
        made = { state: got.state, events: [...made.events, ...got.events] };
      }
      continue;
    }
    if ('giveControl' in rider) {
      // CR 615.5, 613.1b, 611.2a (Khârn the Betrayer): "an opponent of your choice gains control of it": a layer 2 effect with no duration, if it is still on the battlefield.
      const gave = gainControlOfEach(made.state, [[rider.object, rider.to]]);
      made = { state: gave.state, events: [...made.events, ...gave.events] };
      continue;
    }
    if ('counter' in rider) {
      // CR 615.5, 122.6 (Gatta and Luzzu): "put that many +1/+1 counters on it", on the permanent the damage would have been dealt to.
      const put = putCountersOn(
        made.state,
        made.state,
        rider.object,
        rider.counter,
        rider.count,
        rider.controller,
        counterBlockers(made.state),
        counterBonuses(made.state),
      );
      made = { state: put.state, events: [...made.events, ...put.events] };
      continue;
    }
    const tokens = createTokens(made.state, rider.controller, rider.definition, rider.count);
    made = { state: tokens.state, events: [...made.events, ...tokens.events] };
  }
  if (amount <= 0) {
    return { kind: 'dealt', state: made.state, events: [...shielded.events, ...made.events] };
  }
  const info = sourceInfo(made.state, source);
  let state = made.state;
  // CR 120.10: the excess of this damage is read now, before it is marked on the permanent (`made.state` has none of it yet).
  const recipient = to.kind === 'object' ? made.state.objects[to.id] : undefined;
  const excess =
    recipient === undefined
      ? 0
      : excessDamageTo(made.state, recipient, amount, info?.deathtouch === true);
  // CR 120.3 (Hercules): a permanent not yet dealt damage this turn is dealt damage "for the first time each turn" by this damage.
  const first = to.kind === 'object' && !(made.state.turnLog.damagedObjects ?? []).includes(to.id);
  const events: GameEvent[] = [
    ...shielded.events,
    ...made.events,
    {
      kind: 'damageDealt',
      source,
      to,
      amount,
      combat,
      ...(excess > 0 ? { excess } : {}),
      ...(first ? { first: true as const } : {}),
    },
  ];

  const pairKey = `${source}>${to.kind === 'player' ? `p${to.seat}` : to.id}`;
  // CR 120.3, 608.2c (Chandra, Fire of Kaladesh): "if ~ has dealt 3 or more damage this turn": the total this source has dealt this turn, after prevention.
  state = {
    ...state,
    turnLog: {
      ...state.turnLog,
      damageBySource: {
        ...state.turnLog.damageBySource,
        [source]: (state.turnLog.damageBySource?.[source] ?? 0) + amount,
      },
      // CR 120.3 (Impact Resonance): and what this source has dealt this one permanent or player this turn.
      damageByPair: {
        ...state.turnLog.damageByPair,
        [pairKey]: (state.turnLog.damageByPair?.[pairKey] ?? 0) + amount,
      },
    },
  };

  // CR 120.2b, 608.2h (Temple of Power): the noncombat damage by the controller and the colors of the source as it dealt it.
  if (!combat && info !== null) {
    const colors = COLORS.filter((color) =>
      damageSourceMatches(state, source, { colors: [color] }, info.controller),
    );
    if (colors.length > 0) {
      const noncombatDamage: Record<string, number> = { ...state.turnLog.noncombatDamage };
      for (const color of colors) {
        const key = `${info.controller}:${color}`;
        noncombatDamage[key] = (noncombatDamage[key] ?? 0) + amount;
      }
      state = { ...state, turnLog: { ...state.turnLog, noncombatDamage } };
    }
  }

  if (to.kind === 'player') {
    // D-139: "whose controller was dealt combat damage by this creature this turn".
    if (combat) {
      // CR 120.2a: and, for the whole game, the name of the creature that dealt it ("each opponent dealt combat damage this game by a creature named ~").
      const named = sourceNameOf(state, source);
      const before = state.combatDamagedByNames?.[to.seat] ?? [];
      if (named !== null && !before.includes(named)) {
        state = {
          ...state,
          combatDamagedByNames: {
            ...state.combatDamagedByNames,
            [to.seat]: [...before, named],
          },
        };
      }
      state = {
        ...state,
        turnLog: {
          ...state.turnLog,
          combatDamaged: [
            ...state.turnLog.combatDamaged,
            {
              source,
              player: to.seat,
              ...sourceTypesOf(state, source),
              controller: info?.controller ?? null,
            },
          ],
        },
      };
    }
    // CR 120.3: this source has dealt damage to this player this turn ("a creature that dealt damage to you this turn").
    if (
      !(state.turnLog.damagedPlayersBy ?? []).some(
        (d) => d.source === source && d.player === to.seat,
      )
    ) {
      state = {
        ...state,
        turnLog: {
          ...state.turnLog,
          damagedPlayersBy: [
            ...(state.turnLog.damagedPlayersBy ?? []),
            { source, player: to.seat },
          ],
        },
      };
    }
    // D-151, CR 120.3: the damage each player has been dealt this turn ("an opponent was dealt 7 or more damage this turn").
    const taken = [...state.turnLog.damageTaken];
    for (let i = taken.length; i < state.seats.length; i += 1) taken[i] = 0;
    taken[to.seat] = (taken[to.seat] ?? 0) + amount;
    state = { ...state, turnLog: { ...state.turnLog, damageTaken: taken } };
    // CR 120.2b (Chandra's Incinerator): the part of it that was not combat damage.
    if (!combat) {
      const before = state.turnLog.noncombatDamageTaken ?? {};
      state = {
        ...state,
        turnLog: {
          ...state.turnLog,
          noncombatDamageTaken: { ...before, [to.seat]: (before[to.seat] ?? 0) + amount },
        },
      };
    }
    const seat = getSeat(state, to.seat);
    if (info?.infect === true) {
      // CR 120.3b, 702.90b: the damage gives poison counters instead of causing life loss.
      // CR 614.1a (Winding Constrictor): the player gets the poison counters, which an effect of theirs makes more; the source's controller gives them (CR 120.3b).
      const poisoned = givePoisonCounters(state, to.seat, amount, info.controller);
      state = poisoned.state;
      events.push(...poisoned.events);
    } else if (!lifeLossIsLocked(state, to.seat) && !damageCausesNoLifeLoss(state, to.seat)) {
      // CR 120.3a: the damage causes life loss, unless an effect says it doesn't (Archon of Coronation); every other result of the damage still happens.
      // CR 614.1a (Bloodletter of Aclazotz): "If an opponent would lose life during your turn, they lose twice that much life instead": the loss is replaced, not the damage.
      // CR 614.1a (Angel's Grace): the damage may stop the life total at 1; the damage itself is as dealt.
      const lost = lifeLostToDamage(
        state,
        to.seat,
        seat.life,
        lifeLossAfterReplacements(state, to.seat, amount),
      );
      if (lost > 0) {
        state = loseLifeBy(state, to.seat, lost);
        events.push({ kind: 'lifeChanged', seat: to.seat, from: seat.life, to: seat.life - lost });
      }
    }
    if (combat && info !== null && info.toxic > 0) {
      // CR 120.3g, 702.164c: combat damage from a creature with toxic gives poison counters as well.
      const poisoned = givePoisonCounters(state, to.seat, info.toxic, info.controller);
      state = poisoned.state;
      events.push(...poisoned.events);
    }
    if (combat && info?.commanderCard) {
      const key = commanderDamageKey(to.seat, info.commanderCard);
      state = {
        ...state,
        commanderDamage: {
          ...state.commanderDamage,
          [key]: (state.commanderDamage[key] ?? 0) + amount,
        },
      };
    }
  } else {
    const obj = state.objects[to.id];
    if (obj && obj.zone === 'battlefield') {
      const types = derive(state, obj).types;
      const counters = { ...obj.counters };
      let damage = obj.damage;
      let damagedByDeathtouch = obj.damagedByDeathtouch;
      if (types.includes('creature')) {
        if (info?.infect === true || info?.wither === true) {
          // CR 120.3d, 702.80a, 702.90c: -1/-1 counters, not marked damage. They are put on at once and
          // are not damage, so lethal damage (CR 704.5g) does not count them; toughness does.
          // D-380 (CR 122.6, 101.2): a creature that can't have -1/-1 counters gets none; the damage is still dealt (lifelink still gains), it just marks nothing.
          if (!counterBlocked(state, obj, '-1/-1')) {
            // CR 614.1a, 120.3d: the source's controller puts them, so effects on the number put on reach them.
            const put = counterCountOn(
              state,
              obj,
              '-1/-1',
              amount,
              info?.controller ?? controllerOf(state, obj),
            );
            if (put > 0) {
              counters['-1/-1'] = (counters['-1/-1'] ?? 0) + put;
              events.push({
                kind: 'counterAdded',
                object: to.id,
                counter: '-1/-1',
                count: put,
                by: info?.controller ?? controllerOf(state, obj),
              });
            }
          }
        } else {
          // CR 120.3e: damage is marked on a creature.
          damage += amount;
        }
        // CR 702.2b, 704.5h: any damage from a deathtouch source, marked or not, is lethal.
        if (info?.deathtouch) damagedByDeathtouch = true;
      }
      if (types.includes('planeswalker')) {
        // CR 120.3c: damage to a planeswalker removes that many loyalty counters.
        const loyalty = counters.loyalty ?? 0;
        let removed = Math.min(amount, loyalty);
        // CR 614.1a (Deification): damage that would remove all the loyalty counters removes all but one instead.
        if (removed === loyalty && loyalty > 0 && keepsOneLoyalty(state, obj))
          removed = loyalty - 1;
        counters.loyalty = loyalty - removed;
        if (removed > 0) {
          events.push({
            kind: 'counterRemoved',
            object: to.id,
            counter: 'loyalty',
            count: removed,
          });
        }
      }
      if (types.includes('battle')) {
        // CR 120.3h: damage to a battle removes that many defense counters.
        const removed = Math.min(amount, counters.defense ?? 0);
        counters.defense = (counters.defense ?? 0) - removed;
        if (removed > 0) {
          events.push({
            kind: 'counterRemoved',
            object: to.id,
            counter: 'defense',
            count: removed,
          });
        }
      }
      state = patchObject(state, to.id, { damage, damagedByDeathtouch, counters });
      // CR 120.10: the excess damage this permanent has been dealt this turn, added up over the damage events (the excess of each was read before it was marked).
      if (excess > 0) {
        const log = state.turnLog.excessDamage ?? {};
        state = {
          ...state,
          turnLog: {
            ...state.turnLog,
            excessDamage: { ...log, [to.id]: (log[to.id] ?? 0) + excess },
          },
        };
      }
      // CR 120.3: this permanent has been dealt damage this turn ("a creature that was dealt damage this turn").
      if (!(state.turnLog.damagedObjects ?? []).includes(to.id)) {
        state = {
          ...state,
          turnLog: {
            ...state.turnLog,
            damagedObjects: [...(state.turnLog.damagedObjects ?? []), to.id],
          },
        };
      }
      // CR 120.3: this source has dealt damage to this permanent this turn ("a creature dealt damage by this creature this turn"), with the subtypes and the controller the source
      // has as it deals it (CR 113.7a, 608.2h: "dealt damage this turn by a Spider you controlled" reads the source as it was).
      const { subtypes } = sourceTypesOf(state, source);
      const controller = info?.controller ?? null;
      if (
        !(state.turnLog.damagedObjectsBy ?? []).some(
          (d) =>
            d.source === source &&
            d.object === to.id &&
            d.controller === controller &&
            d.subtypes.length === subtypes.length &&
            d.subtypes.every((t) => subtypes.includes(t)),
        )
      ) {
        state = {
          ...state,
          turnLog: {
            ...state.turnLog,
            damagedObjectsBy: [
              ...(state.turnLog.damagedObjectsBy ?? []),
              { source, object: to.id, subtypes, controller },
            ],
          },
        };
      }
      if (info !== null) {
        // CR 120.3, 608.2h: how much of it sources of each player dealt, by the controller the source has as it deals the damage.
        const log = state.turnLog.damageToObjects ?? {};
        const by = [...(log[to.id] ?? [])];
        for (let i = by.length; i < state.seats.length; i += 1) by[i] = 0;
        by[info.controller] = (by[info.controller] ?? 0) + amount;
        state = {
          ...state,
          turnLog: { ...state.turnLog, damageToObjects: { ...log, [to.id]: by } },
        };
      }
    }
  }

  if (info?.lifelink && tally !== undefined) {
    // CR 702.15b, 702.15e: damage dealt at the same time as other damage of the batch: the gain waits for the rest of it, and adds to what the same source gains.
    const entry = tally.gains.find((g) => g.source === source && g.controller === info.controller);
    if (entry === undefined) tally.gains.push({ source, controller: info.controller, amount });
    else entry.amount += amount;
  } else if (info?.lifelink) {
    // CR 120.3f, 702.15b: the source's controller gains that much life.
    const gained = gainLife(state, info.controller, amount, flow, source);
    if (gained.kind === 'asked') return { kind: 'asked', decision: gained.decision };
    state = gained.state;
    events.push(...gained.events);
  }
  // CR 120.3b, 120.3g, 603.2c: the poison counters of infect and of toxic are given at once.
  return { kind: 'dealt', state, events: asOneEvent(events) };
}
