/**
 * The effects that modify one damage event and the order they are applied in (CR 616.1, D-191).
 *
 * Damage that would be dealt can be changed by prevention effects (CR 615): the shields of `prevention.ts` and the static
 * `preventDamageToThis` of the permanent that would be dealt it, and by redirection effects (CR 614.9, `damage-redirect.ts`, D-192): a
 * creature that says the damage that would be dealt to its controller and the others it controls is dealt to it instead. When two or more
 * of them apply to the same event, CR 616.1 gives
 * the affected player the choice of which to apply first, and CR 616.1f repeats the process "taking into account only replacement
 * or prevention effects that would now be applicable" until none is left. This file is the one place that decides what applies:
 *
 * - `damageModifiers(state, event)` lists the effects that apply to the event as it is now, in the default order. It is called
 *   again after every step (CR 616.1f), so an effect that has stopped applying (the event is gone, a shield is used up) is no
 *   longer listed.
 * - `applyModifier` applies one of them: a shield for "all" or a static prevention takes all that is left of the event and is not
 *   used up (CR 615.7: it prevents nothing more once the event is gone, and a shield that prevents nothing is not used up); a
 *   numeric shield prevents up to its size, is reduced by what it prevents and is gone at 0 (CR 615.7).
 * - A redirection changes the recipient: the damage is then dealt to the creature, so the shields of the creature now apply (CR 616.2)
 *   and the ones of the first recipient no longer do. Each redirection is applied at most once to an event (CR 614.5, `used`).
 * - The default order is the shields and static abilities that prevent all damage first, which a player would always choose because
 *   they cost nothing to use, then the numeric shields, oldest first (CR 613.7: by timestamp), then the redirections, oldest first:
 *   "prevention first" (the owner's decision of 2026-11-02). It is what `dealDamage` has always done where there is no redirection, and
 *   what an agent that must give a fixed answer gives.
 * - `damageOrderMatters` is an exact search over the orders (at most `MAX_SEARCHED` effects): it says whether the order can change
 *   what the player ends with, where a result is what reaches the recipient (and who the recipient is) and the shields that remain,
 *   written without ids or timestamps so that two equal shields used in either order are the same result, and where a default order
 *   that is at least as good as every other (it prevents all and keeps the numeric shield) is not asked about either.
 */

import type { Effect, TokenDefinition } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { ChooseOptionDecision, DamageReplacementChoice } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { opponentsOf, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { bonusApplied, bonusesFor, bonusKey } from './damage-bonus';
import { millKey, millsFor } from './damage-mill';
import type { DamageEvent, DamageModifier } from './damage-modifier';
import { markSpent } from './damage-once';
import { modifierText, nameOf } from './damage-order-text';
import { ownerOf, redirectKey, redirectsFor } from './damage-redirect';

export type { DamageEvent, DamageModifier } from './damage-modifier';

import { damageCantBePrevented } from './global-statics';
import { commanderCardOf } from './melded';
import { playerHasProtectionFrom } from './player-protection';
import {
  isShield,
  type Shield,
  type StaticPrevention,
  shieldApplies,
  staticPreventions,
} from './prevention';
import { hasProtectionFrom } from './protection';
import { sourceInfo } from './source-info';

/** The stable key of a modifier: the answer to the question asks for it, so it must not change between a question and its replay. */
export const staticKey = (p: StaticPrevention): string => `static:${p.object}:${p.index}`;
export const shieldKey = (s: Shield): string => `shield:${s.id}`;

/** More effects than this on one event and the question is asked without searching (it never skips a question that should be asked). */
export const MAX_SEARCHED = 6;

/**
 * The effects that apply to `event` as it is now, in the default order (the file comment). Empty when nothing is left of the event
 * or nothing applies. `used` are the keys of the redirections already applied to the event (CR 614.5). Only a permanent on the
 * battlefield can be dealt damage that a shield stops (CR 120.1a).
 */
export function damageModifiers(
  state: GameState,
  event: DamageEvent,
  used: readonly string[] = [],
): readonly DamageModifier[] {
  const found = modifiersFor(state, event, used);
  // CR 615.12a: with "damage can't be prevented" in play, each prevention effect is applied to the event just once.
  return damageCantBePrevented(state, event.combat, event.source)
    ? found.filter((m) => m.kind !== 'prevent' || !used.includes(m.key))
    : found;
}

function modifiersFor(
  state: GameState,
  event: DamageEvent,
  used: readonly string[],
): readonly DamageModifier[] {
  if (event.amount <= 0) return [];
  const { source, to, combat } = event;
  // "Prevent all but 1 of that damage" leaves damage behind, so it is applied to the event once (CR 614.5, 615.1); a prevention of all of it leaves nothing to apply it to.
  const statics: DamageModifier[] = staticPreventions(
    state,
    to,
    combat,
    source,
    event.countersTaken,
  )
    .filter(
      (prevention) =>
        (prevention.keep === undefined &&
          prevention.half !== true &&
          prevention.prevent === undefined) ||
        !used.includes(staticKey(prevention)),
    )
    .map((prevention) => ({
      kind: 'prevent',
      key: staticKey(prevention),
      origin: { kind: 'static', prevention },
    }));
  const redirects = (): DamageModifier[] =>
    redirectsFor(state, to, used, source).map((redirect) => ({
      kind: 'redirect',
      key: redirectKey(redirect),
      origin: { kind: 'redirect', redirect },
    }));
  // CR 614.1a: the increases of the damage, applied after the prevention that the player would always choose first (the file comment).
  const increases = (): DamageModifier[] =>
    bonusesFor(state, event, used).map((bonus) => ({
      kind: 'increase',
      key: bonusKey(bonus),
      origin: { kind: 'increase', bonus },
    }));
  // CR 614.1a: the replacement of the damage by milling goes last by default: it is the effect a player would choose last (the damage is not dealt, but cards are lost).
  const mills = (): DamageModifier[] =>
    millsFor(state, event, used).map((mill) => ({
      kind: 'mill',
      key: millKey(mill),
      origin: { kind: 'mill', mill },
    }));
  if (!state.continuousEffects.some(isShield)) {
    return [...statics, ...increases(), ...redirects(), ...mills()];
  }
  if (to.kind === 'object' && state.objects[to.id]?.zone !== 'battlefield') return statics;
  const fits = state.continuousEffects
    .filter(isShield)
    .filter((s) => shieldApplies(state, s, source, to, combat));
  const toModifier = (shield: Shield): DamageModifier => ({
    kind: 'prevent',
    key: shieldKey(shield),
    origin: { kind: 'shield', shield },
  });
  return [
    ...statics,
    ...fits.filter((s) => s.change.amount === 'all').map(toModifier),
    ...fits.filter((s) => s.change.amount !== 'all').map(toModifier),
    ...increases(),
    ...redirects(),
    ...mills(),
  ];
}

/**
 * A damage event partway through its process: who would be dealt what is left of it (`to`, which a redirection changes), what was
 * prevented, how many effects were applied, the shields now in the state, the redirections already applied (CR 614.5) and the events
 * of the recipients before this one. `lane` is what the current recipient has had applied: its prevented damage is reported when the
 * recipient changes or the process ends (CR 615.6).
 */
export interface Settling {
  /** The event as it began: its source and whether it is combat damage stay the same through the process. */
  readonly event: DamageEvent;
  /** The preventions (keys of `takenKey`) that took a counter off their permanent while this event was settled. */
  readonly taken: readonly string[];
  readonly state: GameState;
  readonly to: DamageRecipient;
  readonly amount: number;
  readonly prevented: number;
  readonly applied: number;
  readonly used: readonly string[];
  readonly lane: { readonly applied: number; readonly prevented: number };
  readonly events: readonly GameEvent[];
  /** The tokens the shields applied so far make for the damage they prevented (CR 615.5), one entry for each shield use. */
  readonly riders: readonly Rider[];
}

/** "For each 1 damage prevented this way, create a token" (CR 615.5): `count` tokens of `definition` for `controller`. */
export interface TokenRider {
  readonly definition: TokenDefinition;
  readonly controller: SeatId;
  readonly count: number;
}

/** "Prevent that damage and put that many +1/+1 counters on it" (CR 615.5, Gatta and Luzzu): `count` counters of `counter` that `controller` puts on `object`, the permanent the damage would have been dealt to. */
export interface CounterRider {
  readonly counter: string;
  readonly controller: SeatId;
  readonly count: number;
  readonly object: ObjectId;
}

/**
 * "If damage is prevented this way, ~ deals that much damage to that source's controller" (CR 615.5, Comeuppance, Deflecting Palm): `origin` (the spell that made the shield) deals `count`
 * damage, not combat damage, to the controller of `source`, the source of the damage that was prevented, or (`creatureOrController`) to `source` itself when it is a creature.
 */
export interface ReflectRider {
  readonly reflect: 'sourceController' | 'creatureOrController';
  readonly origin: ObjectId;
  readonly source: ObjectId;
  readonly count: number;
}

/**
 * "When damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards" (CR 603.12, 615.5, New Way Forward): the triggered ability
 * `controller` gets for the `count` damage prevented from `source`, with `origin` (the spell that made the shield) as its source.
 */
export interface TriggerRider {
  readonly whenPrevented: Effect;
  readonly origin: ObjectId;
  readonly controller: SeatId;
  readonly source: ObjectId;
  readonly count: number;
}

/**
 * "Prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for each one removed this way" (CR 615.5, 122.1, 122.1i, Bloatfly Swarm): up to `count`
 * counters of `counter` come off `object` right after the prevention (none when something stops them from being removed), and with `radEach` each player still in the game gets a rad counter
 * for each one that did, `controller` being the controller of the permanent.
 */
export interface RemoveCountersRider {
  readonly removeCounters: true;
  readonly object: ObjectId;
  readonly counter: string;
  readonly count: number;
  readonly radEach?: true;
  readonly controller?: SeatId;
}

/**
 * "Prevent that damage and an opponent of your choice gains control of it" (CR 615.5, 613.1b, Khârn the Betrayer): right after the prevention, `to` gains control of `object` with no
 * duration (CR 611.2a), unless it has left the battlefield by then.
 */
export interface GiveControlRider {
  readonly giveControl: true;
  readonly object: ObjectId;
  readonly to: SeatId;
}

/**
 * "Instead that player mills that many cards" (CR 614.1a, 701.17a, Undead Alchemist): `seat` mills `count` cards right after the settling, from the top of their library; the damage that
 * would have been dealt is not.
 */
export interface MillRider {
  readonly mill: true;
  readonly seat: SeatId;
  readonly count: number;
  /** The permanent with the replacement and the source of the damage, for the log. */
  readonly source: ObjectId;
  readonly combat: boolean;
  /** The mill is the additional effect of a prevention (CR 615.5), not the damage itself replaced: no `damageMilled` event. */
  readonly quiet?: true;
  /** "... put that many +1/+1 counters on ~" (Szadek): the permanent with the replacement gets as many counters as cards are milled. */
  readonly counters?: { readonly object: ObjectId; readonly kind: '+1/+1' };
}

/** "You gain life equal to the damage prevented this way" (CR 615.5, 119.9, Chant of Vitu-Ghazi): right after the prevention, `seat` gains `count` life; `origin` made the shield. */
export interface GainLifeRider {
  readonly gainLife: true;
  readonly seat: SeatId;
  readonly origin: ObjectId;
  readonly count: number;
}

/** "That creature's owner shuffles it into their library" (CR 615.5, Weeping Angel): right after the prevention, unless the commander's owner sends it to the command zone (CR 903.9b). */
export interface ShuffleRider {
  readonly shuffle: ObjectId;
  readonly commandZone: boolean;
}

export type Rider =
  | ShuffleRider
  | GainLifeRider
  | TokenRider
  | CounterRider
  | ReflectRider
  | TriggerRider
  | RemoveCountersRider
  | GiveControlRider
  | MillRider;

/** The opponents of the player who chooses for a static prevention that gives control away (CR 615.5), still in the game, in seat order; empty when it gives none. */
export const giveControlOptions = (state: GameState, p: StaticPrevention): readonly SeatId[] =>
  p.giveControl === undefined ? [] : opponentsOf(state, p.giveControl.chooser);

/** The rider of a prevention that shuffles the recipient away: a commander goes to the command zone unless its owner said otherwise. */
function shuffleRider(
  current: Settling,
  p: StaticPrevention,
  commandZone: boolean | undefined,
): readonly Rider[] {
  if (p.shuffleRecipient !== true || current.to.kind !== 'object') return [];
  const obj = current.state.objects[current.to.id];
  if (obj === undefined) return [];
  const commander = commanderCardOf(current.state, obj) !== null;
  return [{ shuffle: obj.id, commandZone: commander && commandZone !== false }];
}

/** The answers of the owner of a commander about to be shuffled into a library (CR 903.9b). */
const COMMAND_KEY = 'shuffle:command';
const LIBRARY_KEY = 'shuffle:library';

/** The question of a commander's owner: the command zone instead of the library (CR 903.9b). */
function commanderQuestion(
  current: Settling,
  prevention: StaticPrevention,
  owner: SeatId,
): ReplacementDecision {
  const { source, combat } = current.event;
  const { to } = current;
  const info = sourceInfo(current.state, source);
  const name = to.kind === 'object' ? nameOf(current.state, to.id) : '';
  const choices: DamageReplacementChoice[] = [
    [COMMAND_KEY, `Put ${name} into the command zone instead`] as const,
    [LIBRARY_KEY, `Shuffle ${name} into its owner's library`] as const,
  ].map(([option, text]) => ({
    option,
    kind: 'prevent',
    text,
    object: prevention.object,
    objectName: nameOf(current.state, prevention.object),
    outcome: {
      to,
      ...(to.kind === 'object' ? { toName: name } : {}),
      amount: 0,
      prevented: current.amount,
    },
  }));
  return {
    kind: 'chooseOption',
    seat: owner,
    purpose: 'replacement',
    options: choices.map((c) => c.option),
    source,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    replacement: {
      event: {
        source,
        sourceName: info?.name ?? '',
        to,
        ...(to.kind === 'object' ? { toName: name } : {}),
        amount: current.amount,
        combat,
      },
      choices,
    },
  };
}

/** The rider of a prevention that gives control to `to` (the first opponent when nobody chose): none with no opponent left or no such ability. */
function giveRider(
  current: Settling,
  p: StaticPrevention,
  to: SeatId | undefined,
): readonly Rider[] {
  const [first] = giveControlOptions(current.state, p);
  const seat = to ?? first;
  return seat === undefined ? [] : [{ giveControl: true, object: p.object, to: seat }];
}

export const beginSettling = (state: GameState, event: DamageEvent): Settling => ({
  event,
  state,
  to: event.to,
  amount: event.amount,
  prevented: 0,
  applied: 0,
  used: [],
  lane: { applied: 0, prevented: 0 },
  events: [],
  riders: [],
  taken: [],
});

/** The event as it is at this point of the process: the recipient it would be dealt to now and what is left of it. */
const eventAt = (event: DamageEvent, current: Settling): DamageEvent => ({
  ...event,
  to: current.to,
  amount: current.amount,
});

/** The cards the player would mill in place of the damage, as the process stands (CR 614.1a, `damage-mill.ts`). */
const milledBy = (current: Settling): number =>
  current.riders.reduce((n, r) => ('mill' in r ? n + r.count : n), 0);

/** The effects that apply to the event at this point of the process, in the default order. */
const modifiersAt = (event: DamageEvent, current: Settling): readonly DamageModifier[] =>
  damageModifiers(current.state, eventAt(event, current), current.used);

/** The `damagePrevented` event of the current recipient (CR 615.6), or none when nothing was applied to it. */
const laneEvents = (current: Settling): readonly GameEvent[] =>
  current.lane.applied === 0
    ? []
    : [
        {
          kind: 'damagePrevented',
          source: current.event.source,
          to: current.to,
          amount: current.lane.prevented,
          combat: current.event.combat,
        },
      ];

/** The mark of a prevention that has taken its counter for the batch of damage being dealt at the same time (CR 510.2). */
const takenKey = (p: StaticPrevention): string => `${p.object}:${p.index}`;

/** What a static prevention takes off the permanent as it prevents the event (issue 159), with the events of it; null when it removes none or the permanent has none. */
function counterRemoval(
  current: Settling,
  prevention: StaticPrevention,
): {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly riders: readonly Rider[];
  readonly taken: readonly string[];
} | null {
  const { removeCounter } = prevention;
  const obj = current.state.objects[prevention.object];
  if (removeCounter === undefined || obj === undefined || (obj.counters[removeCounter] ?? 0) < 1) {
    return null;
  }
  // CR 122.1, 615.1 (Bloatfly Swarm): "remove that many +1/+1 counters ..., then give each player a rad counter for each one removed": as many as the damage this applies to, taken
  // right after the prevention (`damage.ts`, where a lock on the removal is read), no more than there are.
  if (prevention.removeThatMany === true) {
    return {
      state: current.state,
      events: [],
      taken: current.taken,
      riders: [
        {
          removeCounters: true,
          object: obj.id,
          counter: removeCounter,
          count: current.amount,
          ...(prevention.giveEachPlayerPerRemoved === 'rad'
            ? { radEach: true as const, controller: controllerOf(current.state, obj) }
            : {}),
        },
      ],
    };
  }
  // CR 510.2, 615.1, 122.1c: several sources that would deal damage at the same time are prevented by one prevention, which takes one counter.
  const key = takenKey(prevention);
  if (current.event.countersTaken?.has(key) === true) return null;
  // CR 122.1: a counter that can't be removed stays; the damage is prevented all the same.
  if (current.event.counterLocked?.(current.state, obj, removeCounter) === true) return null;
  const { [removeCounter]: had = 0, ...others } = obj.counters;
  return {
    taken: [...current.taken, key],
    state: patchObject(current.state, obj.id, {
      counters: had > 1 ? { ...others, [removeCounter]: had - 1 } : others,
    }),
    events: [{ kind: 'counterRemoved', object: obj.id, counter: removeCounter, count: 1 }],
    riders: [],
  };
}

/** Applies one modifier (the file comment): the result is what is left of the event and the shields after it. */
export function applyModifier(
  current: Settling,
  modifier: DamageModifier,
  giveTo?: SeatId,
  commandZone?: boolean,
): Settling {
  const { origin } = modifier;
  if (origin.kind === 'increase') {
    // CR 614.1a, 614.5: the same source deals more (or double) damage; this effect is used for the event, and no prevention is reported for it.
    return {
      ...current,
      // CR 510.2, 615.8 (Impulsive Maneuvers): a one-shot doubling stays for the rest of the step it was used in, and is then spent.
      state:
        origin.bonus.effect === undefined
          ? current.state
          : markSpent(current.state, origin.bonus.effect),
      amount: bonusApplied(current.state, origin.bonus, current.amount),
      applied: current.applied + 1,
      used: [...current.used, modifier.key],
    };
  }
  if (origin.kind === 'mill') {
    // CR 614.1a, 120.3: the damage is not dealt; the damaged player mills that many cards instead (the rider). It is not prevention: nothing is reported as prevented.
    return {
      ...current,
      amount: 0,
      applied: current.applied + 1,
      used: [...current.used, modifier.key],
      riders:
        current.to.kind === 'player'
          ? [
              ...current.riders,
              {
                mill: true,
                seat: current.to.seat,
                count: current.amount,
                source: current.event.source,
                combat: current.event.combat,
                ...(origin.mill.counters === undefined
                  ? {}
                  : { counters: { object: origin.mill.object, kind: origin.mill.counters } }),
              },
            ]
          : current.riders,
    };
  }
  if (origin.kind === 'redirect') {
    // CR 614.9: the same damage is dealt to the creature instead, by the same source; CR 614.5: this redirection is used for the event.
    // Harsh Judgment (CR 614.9): a player, the controller of the source, is dealt the damage instead.
    const { player } = origin.redirect;
    const to: DamageRecipient =
      player === undefined
        ? { kind: 'object', id: origin.redirect.object }
        : { kind: 'player', seat: player };
    // CR 702.16e, 616.2: the new recipient's protection from the source applies to the damage it would now be dealt, and prevents all of it (CR 615.12: unless damage
    // can't be prevented). Protection costs the player nothing, so it is applied at once, as `dealDamageAsking` does for the first recipient.
    const receiver =
      player === undefined ? current.state.objects[origin.redirect.object] : undefined;
    const shielded =
      !damageCantBePrevented(current.state, current.event.combat, current.event.source) &&
      (player === undefined
        ? receiver !== undefined && hasProtectionFrom(current.state, receiver, current.event.source)
        : playerHasProtectionFrom(current.state, player, current.event.source));
    return {
      ...current,
      to,
      applied: current.applied + 1,
      used: [...current.used, modifier.key],
      ...(shielded
        ? {
            amount: 0,
            prevented: current.prevented + current.amount,
            lane: { applied: 1, prevented: current.amount },
          }
        : { lane: { applied: 0, prevented: 0 } }),
      events: [
        ...current.events,
        ...laneEvents(current),
        {
          kind: 'damageRedirected',
          source: current.event.source,
          from: current.to,
          to,
          amount: current.amount,
          combat: current.event.combat,
        },
      ],
    };
  }
  if (damageCantBePrevented(current.state, current.event.combat, current.event.source)) {
    // CR 615.12: the prevention effect is applied, prevents nothing and leaves a shield as it was, but its additional effects take place (the counter a static
    // prevention removes). CR 615.12a: it is applied to this event just once.
    const removal = origin.kind === 'static' ? counterRemoval(current, origin.prevention) : null;
    return {
      ...current,
      ...(removal === null
        ? {}
        : {
            state: removal.state,
            events: [...current.events, ...removal.events],
            riders: [...current.riders, ...removal.riders],
            taken: removal.taken,
          }),
      // CR 615.12a, 615.5: the prevention does not prevent, but its additional effect still happens.
      ...(origin.kind === 'static' && origin.prevention.shuffleRecipient === true
        ? { riders: [...current.riders, ...shuffleRider(current, origin.prevention, commandZone)] }
        : {}),
      ...(origin.kind === 'static' && origin.prevention.millOpponents !== undefined
        ? { riders: [...current.riders, ...millRiders(current, origin.prevention, current.amount)] }
        : {}),
      ...(origin.kind === 'static' && origin.prevention.giveControl !== undefined
        ? {
            riders: [
              ...current.riders,
              ...(removal?.riders ?? []),
              ...giveRider(current, origin.prevention, giveTo),
            ],
          }
        : {}),
      applied: current.applied + 1,
      used: [...current.used, modifier.key],
    };
  }
  const lane = (took: number) => ({
    applied: current.lane.applied + 1,
    prevented: current.lane.prevented + took,
  });
  if (origin.kind === 'static' || origin.shield.change.amount === 'all') {
    // Issue 159 (Unbreathing Horde): "prevent that damage and remove a +1/+1 counter from it": one counter for each event the ability prevents.
    const removal = origin.kind === 'static' ? counterRemoval(current, origin.prevention) : null;
    // "Prevent all but 1 of that damage" (Ajani Steadfast's emblem, CR 615.1): the damage that is left is dealt, what is more than it is prevented.
    // "Prevent half that damage, rounded up" (Gisela, CR 615.1): the half that is dealt is the one rounded down.
    const kept =
      origin.kind !== 'static'
        ? 0
        : origin.prevention.half === true
          ? Math.floor(current.amount / 2)
          : origin.prevention.prevent !== undefined
            ? // "Prevent 1 of that damage" (Heart-Shaped Herb, CR 615.1): at most that much is prevented; what is left is dealt.
              Math.max(0, current.amount - origin.prevention.prevent)
            : Math.min(current.amount, origin.prevention.keep ?? 0);
    return {
      ...current,
      ...(removal === null
        ? {}
        : {
            state: removal.state,
            events: [...current.events, ...removal.events],
            taken: removal.taken,
          }),
      amount: kept,
      prevented: current.prevented + current.amount - kept,
      applied: current.applied + 1,
      used: [...current.used, modifier.key],
      lane: lane(current.amount - kept),
      // CR 615.8: a shield that prevented the damage of an event "the next time" is used up, whatever the amount; one that prevents nothing is not (CR 609.7b).
      // CR 510.2 (Impulsive Maneuvers): the combat damage of one creature in one step is one time, so the shield stays for the rest of that step and is then spent.
      ...(origin.kind === 'shield' && origin.shield.change.once === true && current.amount > 0
        ? {
            state:
              current.event.combat === true
                ? markSpent(current.state, origin.shield.id)
                : {
                    ...current.state,
                    continuousEffects: current.state.continuousEffects.filter(
                      (e) => e.id !== (origin.shield as Shield).id,
                    ),
                  },
          }
        : {}),
      riders:
        origin.kind === 'static'
          ? [
              ...staticRider(current, origin.prevention, current.amount - kept),
              ...(removal?.riders ?? []),
              ...giveRider(current, origin.prevention, giveTo),
              ...shuffleRider(current, origin.prevention, commandZone),
              ...millRiders(current, origin.prevention, current.amount - kept),
            ]
          : origin.kind === 'shield'
            ? withRider(
                current.riders,
                origin.shield,
                current.amount,
                current.to,
                current.event.source,
              )
            : current.riders,
    };
  }
  const shield = origin.shield;
  const size = shield.change.amount as number;
  const take = Math.min(current.amount, size);
  const left = size - take;
  const continuousEffects = current.state.continuousEffects.flatMap((e) => {
    if (e.id !== shield.id) return [e];
    // CR 615.7: "once the shield has been reduced to 0" it is gone.
    return left === 0 ? [] : [{ ...e, change: { ...shield.change, amount: left } }];
  });
  return {
    ...current,
    state: { ...current.state, continuousEffects },
    amount: current.amount - take,
    prevented: current.prevented + take,
    applied: current.applied + 1,
    lane: lane(take),
    riders: withRider(current.riders, shield, take, current.to, current.event.source),
  };
}

/** CR 615.5 (The Mindskinner): each opponent of the controller mills one card for each point of damage the prevention took. */
function millRiders(current: Settling, p: StaticPrevention, amount: number): readonly Rider[] {
  const mill = p.millOpponents;
  if (mill === undefined || amount <= 0) return [];
  return opponentsOf(current.state, mill.controller).map((seat) => ({
    mill: true as const,
    quiet: true as const,
    seat,
    count: amount,
    source: p.object,
    combat: current.event.combat === true,
  }));
}

/** CR 615.5, 122.6 (Vigor): the counters a static prevention puts on the permanent the damage would have been dealt to, one for each point of damage it prevented. */
function staticRider(
  current: Settling,
  prevention: StaticPrevention,
  prevented: number,
): readonly Rider[] {
  const made = prevention.perPrevented;
  if (made !== undefined && prevented > 0) {
    return [...current.riders, { ...made, count: prevented }];
  }
  const counters = prevention.countersPrevented;
  if (counters === undefined || prevented <= 0 || current.to.kind !== 'object') {
    return current.riders;
  }
  return [...current.riders, { ...counters, count: prevented, object: current.to.id }];
}

/** CR 615.5: the additional effect of a shield, "for each 1 damage prevented this way, create a token", for the `prevented` damage it took. */
function withRider(
  riders: readonly Rider[],
  shield: Shield,
  prevented: number,
  to: DamageRecipient,
  source: ObjectId,
): readonly Rider[] {
  if (prevented <= 0) return riders;
  const reflect = shield.change.reflect;
  if (reflect !== undefined) {
    return [...riders, { reflect: reflect.to, origin: reflect.origin, source, count: prevented }];
  }
  const trigger = shield.change.whenPrevented;
  if (trigger !== undefined) {
    return [
      ...riders,
      {
        whenPrevented: trigger.effect,
        origin: trigger.origin,
        controller: trigger.controller,
        source,
        count: prevented,
      },
    ];
  }
  const made = shield.change.perPrevented;
  if (made !== undefined) return [...riders, { ...made, count: prevented }];
  const gain = shield.change.gainPrevented;
  if (gain !== undefined) {
    return [
      ...riders,
      { gainLife: true, seat: gain.controller, origin: gain.origin, count: prevented },
    ];
  }
  const counters = shield.change.countersPrevented;
  // CR 615.5 (Gatta and Luzzu): the counters go on the permanent the damage would have been dealt to.
  if (counters !== undefined && to.kind === 'object') {
    return [...riders, { ...counters, count: prevented, object: to.id }];
  }
  return riders;
}

/** The shields that are interchangeable: the same effect on the same event, whatever their ids and timestamps (two Fog-like shields, two "prevent the next 3" of one kind). */
const groupOf = (e: Shield): string =>
  JSON.stringify([
    e.change.scope,
    e.change.amount === 'all',
    e.change.recipients ?? null,
    e.change.sources ?? null,
    e.change.sourceFilter ?? null,
    e.change.perPrevented ?? null,
    e.change.countersPrevented ?? null,
    e.change.gainPrevented ?? null,
    e.change.once ?? null,
    e.change.reflect ?? null,
    e.change.whenPrevented ?? null,
    e.objects,
    e.players ?? null,
    e.until,
  ]);

/**
 * A shield of the game as the process began, with its group: kept from the start, because a used-up shield is no longer in the state, and
 * all of them are kept, because a redirection can make a shield that did not apply to the event apply to it (CR 616.2).
 */
interface Member {
  readonly id: string;
  readonly group: string;
}

const membersOf = (state: GameState): readonly Member[] =>
  state.continuousEffects.filter(isShield).map((s) => ({ id: s.id, group: groupOf(s) }));

const recipientKey = (to: DamageRecipient): string =>
  to.kind === 'player' ? `p${to.seat}` : `o${to.id}`;

/**
 * One result of the orders: what is left of the event, who it is dealt to and, for each group of interchangeable shields, what each of
 * them has left (descending, 0 for one that is gone, infinity for one that prevents all and is never used up). Written without ids, so
 * that two equal shields used in either order are the same result; with nothing left to deal, the recipient does not matter.
 */
interface Outcome {
  readonly amount: number;
  readonly to: DamageRecipient;
  readonly left: ReadonlyMap<string, readonly number[]>;
  /** The counters the prevention effects applied so far put on the recipient (Vigor): more is better for the player. */
  readonly counters: number;
  /** The cards the replacements by milling applied so far make the player mill: fewer is better for the player. */
  readonly milled: number;
  /** The tokens the preventions applied so far make (CR 615.5), counted as good when the affected player gets them and bad when another does. */
  readonly tokens: number;
  /** The counters those replacements put on the permanents that have them (Szadek): fewer is better for the player dealt the damage. */
  readonly fed: number;
  readonly key: string;
}

/** The tokens for the affected player less those for others: see `Outcome.tokens`. */
const tokenBalance = (current: Settling): number => {
  const affected = affectedSeat(current.state, current.to);
  return current.riders.reduce(
    (n, r) => ('definition' in r ? n + (r.controller === affected ? r.count : -r.count) : n),
    0,
  );
};

function summarize(current: Settling, members: readonly Member[]): Outcome {
  const left = new Map<string, number[]>();
  for (const m of members) {
    const e = current.state.continuousEffects.find((c) => c.id === m.id);
    const size = e !== undefined && isShield(e) ? e.change.amount : 0;
    const list = left.get(m.group) ?? [];
    list.push(size === 'all' ? Number.POSITIVE_INFINITY : size);
    left.set(m.group, list);
  }
  for (const list of left.values()) list.sort((a, b) => b - a);
  const counters = current.riders.reduce((n, r) => ('counter' in r ? n + r.count : n), 0);
  const milled = milledBy(current);
  const tokens = tokenBalance(current);
  const fed = current.riders.reduce(
    (n, r) => ('mill' in r && r.counters !== undefined ? n + r.count : n),
    0,
  );
  const key = `${current.amount}|${counters}|${milled}|${tokens}|${fed}|${current.amount > 0 ? recipientKey(current.to) : '-'}|${[
    ...left,
  ]
    .map(([g, l]) => `${g}=${l.join(',')}`)
    .sort()
    .join(';')}`;
  return { amount: current.amount, to: current.to, left, counters, milled, tokens, fed, key };
}

/**
 * Whether `a` is at least as good for the player as `b`: no more damage reaches the recipient, to the same recipient when any does (damage
 * to a creature and damage to the player are not the same thing), and no shield has less left (a shield kept is a shield for the rest of
 * the turn). Prevent-all first dominates every order that uses a numeric shield for nothing, so that order is never asked about; two
 * results that each keep something the other loses do not dominate each other, and ask.
 */
function dominates(a: Outcome, b: Outcome): boolean {
  if (a.amount > b.amount || a.counters < b.counters || a.milled > b.milled || a.fed > b.fed) {
    return false;
  }
  if (a.tokens < b.tokens) return false;
  if (a.amount > 0 && recipientKey(a.to) !== recipientKey(b.to)) return false;
  for (const [group, theirs] of b.left) {
    const mine = a.left.get(group) ?? [];
    if (theirs.some((size, i) => (mine[i] ?? 0) < size)) return false;
  }
  return true;
}

/**
 * Every result the orders can give (a depth-first search, memoised on what the future depends on: the result so far, who the recipient is
 * and the redirections already used), by key.
 */
function outcomes(
  current: Settling,
  members: readonly Member[],
  memo: Map<string, ReadonlyMap<string, Outcome>>,
): ReadonlyMap<string, Outcome> {
  const here = summarize(current, members);
  const at = `${here.key}#${recipientKey(current.to)}#${[...current.used].sort().join(',')}`;
  const known = memo.get(at);
  if (known !== undefined) return known;
  const options = modifiersAt(current.event, current);
  const found = new Map<string, Outcome>();
  if (options.length === 0) {
    found.set(here.key, here);
  } else {
    for (const option of options) {
      for (const [k, o] of outcomes(applyModifier(current, option), members, memo)) {
        found.set(k, o);
      }
    }
  }
  memo.set(at, found);
  return found;
}

/** What is left of the event, who is dealt it and what is prevented, when the default order follows `from` to its end: the result a player gets by choosing nothing. */
function followDefault(from: Settling): Settling {
  let walk = from;
  for (;;) {
    const [first] = modifiersAt(walk.event, walk);
    if (first === undefined) return walk;
    walk = applyModifier(walk, first);
  }
}

/**
 * Whether the order of the effects that apply to `event` (given as `current`) matters to the affected player (the file comment):
 * false for fewer than two effects, when every order ends the same (two Fogs, two equal shields) and when the default order is at
 * least as good as every other (a shield that prevents all, then a numeric one that is kept); true when another order can be better
 * or worse in a way the default is not, and, without searching, when more than `MAX_SEARCHED` effects apply.
 */
export function damageOrderMatters(
  _event: DamageEvent,
  current: Settling,
  options: readonly DamageModifier[],
): boolean {
  if (options.length < 2) return false;
  if (options.length > MAX_SEARCHED) return true;
  const members = membersOf(current.state);
  const results = outcomes(current, members, new Map());
  if (results.size === 1) return false;
  const byDefault = summarize(followDefault(current), members);
  return ![...results.values()].every((r) => dominates(byDefault, r));
}

/**
 * How a run of damage events (one instruction of a spell or ability, one combat damage step) gets its answers (D-191): `answers` are the
 * keys already given, in the order the questions come, and `used` counts how many the run has read. The run is simulated from the
 * state it began with, so asking again after an answer asks the same questions in the same order. With `ask` false (the rider of a mana
 * ability, which resolves inside a payment and cannot wait for an answer) the default order is used where a question would be asked.
 */
export interface OrderFlow {
  readonly answers: readonly string[];
  used: number;
  readonly ask: boolean;
}

/** A flow that asks, with the answers given so far. */
export const askingFlow = (answers: readonly string[] = []): OrderFlow => ({
  answers,
  used: 0,
  ask: true,
});

/** A flow that never asks: the default order everywhere. */
export const quietFlow = (): OrderFlow => ({ answers: [], used: 0, ask: false });

/**
 * What settling an event gives: the state with the shields used, who is dealt what is still to be dealt (CR 615.6; `to` is not the recipient
 * of the event when a redirection was applied, CR 614.9) and the events (`damagePrevented` for each recipient that had damage prevented and
 * `damageRedirected` for each redirection, in the order they were applied).
 */
export interface Settled {
  readonly kind: 'settled';
  readonly state: GameState;
  readonly to: DamageRecipient;
  readonly remaining: number;
  readonly events: readonly GameEvent[];
  /** The preventions that took a counter for this event, to be remembered for the rest of the batch. */
  readonly countersTaken: readonly string[];
  /** The tokens to create for the damage the shields prevented (CR 615.5), in the order the shields were applied. */
  readonly riders: readonly Rider[];
}

/** The decision of a replacement question, before the engine gives it its id. */
export type ReplacementDecision = Omit<ChooseOptionDecision, 'id' | 'replacement'> & {
  readonly replacement: import('../state/decisions').ReplacementQuestion;
};

/** A question the affected player must answer before the event can be settled. Nothing was changed. */
export interface Asked {
  readonly kind: 'asked';
  readonly decision: ReplacementDecision;
}

/**
 * The affected player of a damage event: the damaged player, or the controller of the damaged permanent (CR 616.1). It is asked again for the
 * recipient the event has at each step, so a redirection to a creature of another player would change the player (the engine redirects only
 * to a creature of the controller of the recipient: `validate-redirect.ts`).
 */
function affectedSeat(state: GameState, to: DamageRecipient): SeatId {
  if (to.kind === 'player') return to.seat;
  const obj = state.objects[to.id];
  return obj === undefined ? 0 : controllerOf(state, obj);
}

/** The question for the effects `options` that apply to the event at `current`: each choice with what happens if it goes first and the rest follow the default order. */
function question(current: Settling, options: readonly DamageModifier[]): ReplacementDecision {
  const { source, combat } = current.event;
  const { to } = current;
  const choices: DamageReplacementChoice[] = options.map((m) => {
    const end = followDefault(applyModifier(current, m));
    const owner =
      m.origin.kind === 'static'
        ? m.origin.prevention.object
        : m.origin.kind === 'redirect'
          ? ownerOf(m.origin.redirect)
          : m.origin.kind === 'increase'
            ? m.origin.bonus.object
            : m.origin.kind === 'mill'
              ? m.origin.mill.object
              : undefined;
    return {
      option: m.key,
      kind: m.kind,
      text: modifierText(current.state, m, to),
      ...(owner === undefined ? {} : { object: owner, objectName: nameOf(current.state, owner) }),
      outcome: {
        to: end.to,
        ...(end.to.kind === 'object' ? { toName: nameOf(current.state, end.to.id) } : {}),
        amount: end.amount,
        prevented: end.prevented - current.prevented,
        ...(milledBy(end) > milledBy(current) ? { milled: milledBy(end) - milledBy(current) } : {}),
      },
    };
  });
  const info = sourceInfo(current.state, source);
  return {
    kind: 'chooseOption',
    seat: affectedSeat(current.state, to),
    purpose: 'replacement',
    options: options.map((m) => m.key),
    source,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    replacement: {
      event: {
        source,
        sourceName: info?.name ?? '',
        to,
        ...(to.kind === 'object' ? { toName: nameOf(current.state, to.id) } : {}),
        amount: current.amount,
        combat,
      },
      choices,
    },
  };
}

/** The option of the question "which opponent gains control" that stands for `seat`. */
export const giveControlKey = (seat: SeatId): string => `give:${seat}`;

/**
 * The question of a prevention that has the controller of the permanent choose an opponent who gains control of it (CR 615.5, Khârn the Betrayer): one choice for each opponent, each
 * leading to the same damage result; it is a `replacement` question of the controller (the affected player), so the same answers and replays carry it.
 */
function giveQuestion(
  current: Settling,
  prevention: StaticPrevention,
  seats: readonly SeatId[],
): ReplacementDecision {
  const { source, combat } = current.event;
  const { to } = current;
  const info = sourceInfo(current.state, source);
  const name = nameOf(current.state, prevention.object);
  const choices: DamageReplacementChoice[] = seats.map((seat) => ({
    option: giveControlKey(seat),
    kind: 'prevent',
    text: `Player ${seat + 1} gains control of ${name}`,
    object: prevention.object,
    objectName: name,
    outcome: {
      to,
      ...(to.kind === 'object' ? { toName: nameOf(current.state, to.id) } : {}),
      amount: 0,
      prevented: current.amount,
    },
  }));
  return {
    kind: 'chooseOption',
    seat: affectedSeat(current.state, to),
    purpose: 'replacement',
    options: choices.map((c) => c.option),
    source,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    replacement: {
      event: {
        source,
        sourceName: info?.name ?? '',
        to,
        ...(to.kind === 'object' ? { toName: nameOf(current.state, to.id) } : {}),
        amount: current.amount,
        combat,
      },
      choices,
    },
  };
}

/**
 * Settles `event` (CR 616.1): the effects that apply are listed, one is applied, and the list is made again (CR 616.1f), until none is
 * left. With one effect, or when the order cannot matter (`damageOrderMatters`), the default order is used and nothing is asked; otherwise
 * the affected player chooses: the answer comes from `flow` (the question is returned, with nothing changed, when it has none left to
 * give). With a flow that does not ask, the default order is used.
 */
export function settleDamage(state: GameState, event: DamageEvent): Settled;
export function settleDamage(
  state: GameState,
  event: DamageEvent,
  flow: OrderFlow,
): Settled | Asked;
export function settleDamage(
  state: GameState,
  event: DamageEvent,
  flow: OrderFlow = quietFlow(),
): Settled | Asked {
  let current = beginSettling(state, event);
  // Once the order is known not to matter, the rest of the process follows the default order too: every order ends the same.
  let free = false;
  for (;;) {
    const options = modifiersAt(event, current);
    const [first] = options;
    if (first === undefined) break;
    let pick = first;
    if (options.length > 1 && !free) {
      if (!damageOrderMatters(event, current, options)) {
        free = true;
      } else if (flow.ask) {
        const answer = flow.answers[flow.used];
        if (answer === undefined) return { kind: 'asked', decision: question(current, options) };
        flow.used += 1;
        // The answer was checked against the options when it was given; the state is the same now, so it is one of them.
        pick = options.find((m) => m.key === answer) ?? first;
      }
    }
    // CR 615.5 (Khârn the Betrayer): "an opponent of your choice gains control of it": asked when two or more opponents are left, else the only one (or the first, with no question).
    let giveTo: SeatId | undefined;
    if (pick.origin.kind === 'static' && pick.origin.prevention.giveControl !== undefined) {
      const seats = giveControlOptions(current.state, pick.origin.prevention);
      if (seats.length > 1 && flow.ask) {
        const answer = flow.answers[flow.used];
        if (answer === undefined) {
          return { kind: 'asked', decision: giveQuestion(current, pick.origin.prevention, seats) };
        }
        flow.used += 1;
        giveTo = seats.find((seat) => giveControlKey(seat) === answer);
      }
    }
    // CR 903.9b: the owner of a commander that a prevention would shuffle into a library chooses the command zone or the library.
    let commandZone: boolean | undefined;
    if (
      pick.origin.kind === 'static' &&
      pick.origin.prevention.shuffleRecipient === true &&
      current.to.kind === 'object'
    ) {
      const obj = current.state.objects[current.to.id];
      if (obj !== undefined && commanderCardOf(current.state, obj) !== null && flow.ask) {
        const answer = flow.answers[flow.used];
        if (answer === undefined) {
          return {
            kind: 'asked',
            decision: commanderQuestion(current, pick.origin.prevention, obj.owner),
          };
        }
        flow.used += 1;
        commandZone = answer === COMMAND_KEY;
      }
    }
    current = applyModifier(current, pick, giveTo, commandZone);
  }
  return {
    kind: 'settled',
    state: current.state,
    to: current.to,
    remaining: current.amount,
    events: [...current.events, ...laneEvents(current)],
    countersTaken: current.taken,
    riders: current.riders,
  };
}
