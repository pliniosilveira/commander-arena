/**
 * Triggered abilities (CR 603): noticing that one has triggered.
 *
 * `collectTriggers` reads the events a batch of game changes produced and adds a `PendingTrigger`
 * for every triggered ability whose trigger event they contain (CR 603.2). The pending triggers
 * wait in `GameState.pendingTriggers` until `putTriggersOnStack` (trigger-stack.ts) puts them on the
 * stack the next time a player would receive priority (CR 603.3). A resolving spell or ability hands its events over before each
 * instruction of its text runs (CR 608.2c, `continueResolution`), so `state` is the game right after them, not after the whole spell.
 *
 * Which objects are checked, and how they look (CR 603.10):
 * - Normally the objects that exist immediately after the event, so an enters ability sees the
 *   permanents on the battlefield including the newcomers (CR 603.6a).
 * - Leaves-the-battlefield triggers and "whenever you sacrifice" abilities look back in time
 *   (CR 603.10a): the objects on the battlefield immediately before the event, as they were. Objects
 *   that leave together see each other leave, and a permanent that leaves sees itself leave. The
 *   engine keeps the last-known information of everything that leaves (`GameState.lki`).
 *
 * The intervening "if" (CR 603.4) is checked here, against the same battlefield the trigger event
 * is matched on, and again when the ability resolves (`stack.ts`). For the look-back triggers
 * (CR 603.10a) the check reads the game as it is after the event, so `validateCard` refuses an
 * intervening "if" that counts permanents on one of them (`ast/supported.ts`).
 *
 * A Saga's chapter abilities (CR 714.2) trigger from the `counterAdded` events of lore counters, once
 * for each chapter number the counters newly reached (rules/saga.ts).
 *
 * Delayed triggered abilities (CR 603.7) are kept in `GameState.delayedTriggers` and found here too
 * (`findDelayedTriggers`, D-121); reflexive triggers (CR 603.12) are made by `may-effects.ts` when an effect
 * resolves. Not yet: triggers of objects outside the battlefield; see docs/ROADMAP.md. A trigger's targets are chosen as it goes on the stack
 * (CR 603.3d, trigger-stack.ts).
 */

import { LOOK_BACK_TRIGGER_KINDS } from '../ast/features';
import type {
  Ability,
  Condition,
  Effect,
  Trigger,
  TriggerStep,
  TriggerSubject,
  Zone,
} from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget, DamageRecipient } from '../state/combat-types';
import type { VoteCast } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf } from '../state/ops';
import type {
  DelayedTrigger,
  GameObject,
  GameState,
  PendingTrigger,
  StepId,
  TriggeredAbility,
} from '../state/types';
import { abilityKey } from './ability-key';
import { amountOf, statOf } from './amounts';
import { chosenOf } from './chosen';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { spellCouldTargetCheck } from './copy-candidates';
import { countersPutAt } from './counters-put';
import { attackerDefender, defenderOf } from './defending';
import { derive } from './derive';
import { findDungeonTriggers } from './dungeon';
import { emblemsOf } from './emblem';
import { entryDoesNotTrigger } from './enter-silence';
import { compares } from './filter-match';
import { findInitiativeTriggers } from './initiative';
import { findLaterTriggers } from './later-triggers';
import { isLoyaltyAbility } from './loyalty';
import { manaColorMask } from './mana-color-mask';
import { findMonarchTriggers } from './monarch';
import { findRadTriggers } from './rad';
import { findRingTriggers } from './ring';
import { chaptersReached, loreChange, readAheadBlocks } from './saga';
import { countMatching, losesHexproofAndWard, matchesFilter, type SelectContext } from './select';
import { objectOrLki } from './source-info';
import { findSpeedTriggers } from './speed';
import { findStateTriggers } from './state-triggers';
import { withDoubledTriggers } from './trigger-doubling';
import {
  readsTriggerDamage,
  readsTriggerDamagedObject,
  readsTriggerPlayer,
} from './trigger-subject';
import { isAbilityOfDoor } from './unlock-legality';

/** Trigger kinds that look back in time (CR 603.10a). */
const LOOK_BACK: ReadonlySet<Trigger['kind']> = new Set(LOOK_BACK_TRIGGER_KINDS);

/**
 * The step each `step` trigger names (CR 500.1, 500.2): the precombat and postcombat main phases are the
 * steps of those names here, and "combat ends" the end of combat step (CR 511).
 */
const STEP_OF: Readonly<Record<TriggerStep, StepId>> = {
  upkeep: 'upkeep',
  draw: 'draw',
  main1: 'precombatMain',
  beginCombat: 'beginningOfCombat',
  combatEnd: 'endOfCombat',
  main2: 'postcombatMain',
  endStep: 'end',
};
// CR 514.3a (Necromancy): the cleanup step too, for the engine's own delayed trigger at the beginning of the next one (`cleanupStep`).
const TRIGGER_STEP_IDS: ReadonlySet<StepId> = new Set<StepId>([
  ...Object.values(STEP_OF),
  'cleanup',
]);

/** Who caused the trigger event: an object, a seat, or both. */
interface Occurrence {
  readonly subject: ObjectId | null;
  readonly seat: SeatId | null;
  /** For `becomesTarget`: the object that became a target, while `subject` is what targeted it. */
  readonly target?: ObjectId;
  /** For `entersCausesTrigger`: the permanent that entered, whose own ability is `subject` on the stack. */
  readonly entered?: ObjectId;
  /** For `becomesTarget` with `orYou`: the player (not a permanent) that became the target. */
  readonly playerTarget?: SeatId;
  /** For `becomesTarget` with `batch`: the objects the same spell or ability targeted in the events before this one of the same batch (CR 603.2c: "one or more" triggers once). */
  readonly earlierTargets?: readonly ObjectId[];
  /** For `chapter`: the chapter number that was reached (CR 714.2b). */
  readonly chapter?: number;
  /** For `dealsCombatDamage`: what the damage was dealt to. */
  readonly damaged?: DamageRecipient;
  /** For `entersBattlefield` with `attachedToCreature`: the creature the permanent entered attached to. */
  readonly attachedHost?: ObjectId;
  /** For `leftGraveyard`: the card as it was in the graveyard it left (CR 400.7), which the trigger's filter reads; for `discarded`, a shown card that went to a library. */
  readonly card?: ObjectId;
  /** For `discarded`: the card went unshown to a library, so none of its characteristics is defined (CR 701.9c), whatever was last known of it in the hand. */
  readonly unknown?: true;
  /** For `leavesBattlefield`: the zone the permanent went to. */
  readonly toZone?: Zone;
  /** For `drawn`: how many cards the player has drawn this turn, this one included. */
  readonly nth?: number;
  /** For `drawn`: this was the first card the active player drew in their draw step (CR 504.1). */
  readonly firstInDrawStep?: true;
  /** For `explores` (CR 701.44a): whether the card revealed as the permanent explored was a land card. */
  readonly revealed?: 'land' | 'nonland';
  /** For `attacks`: whom the creature was declared as attacking (CR 508.1b). */
  readonly attackTarget?: AttackTarget;
  /** The player the event is about, for `triggerPlayer` (D-133). */
  readonly player?: SeatId;
  /** The damage the event dealt, for `triggerDamage` and `dealtDamage` (D-133). */
  readonly damage?: number;
  /** For `sourceDealsDamage` (CR 120.2): the source that dealt the damage, which `subject` is not (that is the permanent damaged, if it was one). */
  readonly damageSource?: ObjectId;
  readonly targetCount?: number;
  /** For `playsCard`: the zone the land was played from or the spell was cast from (CR 305.1, 601.2a), for "from exile". */
  readonly fromZone?: Zone;
  /** For `playsCard` with `landsOnly`: the card was played as a land (CR 305.1), not cast. */
  readonly landPlay?: true;
  /** For `playsCard` with `fromLinkedExile`: the permanent whose `playFromLinkedExile` permission the card was played with (Share the Spoils, CR 607.2a). */
  readonly viaLinkedExile?: ObjectId;
  /** For `castSpell` with `viaSource`: the permanent whose `castFromTopOfLibrary` permission the spell was cast with (Galea, Kindler of Hope, CR 601.3). */
  readonly viaLibrary?: ObjectId;
  /** For `lifeGained`: how many times the player has gained life this turn, this one included (D-149). */
  readonly gainNth?: number;
  /** For `milled`: the cards the instruction milled, as the objects they became in the graveyard (CR 701.17a), which the trigger's filter reads. */
  readonly cards?: readonly ObjectId[];
  /** For `lifeLost`: whether this is the first time the player lost life this turn (CR 119.3, 603.2). */
  readonly firstLoss?: boolean;
  /** For `surveils`: whether this is the first surveil of the player this turn (CR 603.2, Whispering Snitch). */
  readonly firstSurveil?: boolean;
  /** For `countersAdded`: the kind of the counters put on (D-149). */
  readonly counter?: string;
  /** For `countersAdded`: how many counters were put on in this instance of putting (issue 121: `reaches`). */
  readonly countersPut?: number;
  /** For `becomesAttached` (CR 701.3): the permanent the attachment became attached to. */
  readonly host?: ObjectId;
  /** For `becomesUnattached` (CR 701.3d): the Aura or Equipment that became unattached, while `subject` is the permanent it was attached to. */
  readonly attachment?: ObjectId;
  /** For `becomesTapped`: the permanent was tapped as it was declared as an attacker (CR 508.1f, D-510). */
  readonly attacker?: true;
  /** For `doorUnlocked`: which half of the Room was unlocked, 0 the left half and 1 the right half (CR 709.5h). */
  readonly door?: number;
  /** For `attackBatch`: the creatures declared as attackers and the players they were declared as attacking (D-149). */
  readonly attackers?: readonly ObjectId[];
  readonly attacked?: readonly SeatId[];
  /** For `becomesBlockedBy` (CR 509.3d, 702.25a): the creature that was declared as a blocker of the subject, the one `triggerSources` names in the effect. */
  readonly blocker?: ObjectId;
  /** For `blocks` with `blocksCreature` (CR 509.3b): the attacking creature the subject blocks, the one `triggerSources` names in the effect. */
  readonly blocked?: ObjectId;
  /** For `attackBatch` (D-643): for each creature declared, the player it attacked or the controller of the planeswalker it attacked. */
  readonly attackedAt?: readonly SeatId[];
  /** For `votingFinished` (CR 701.38a): who voted for what in the vote that finished. */
  readonly votes?: readonly VoteCast[];
  /**
   * For `attackBatch`: as `attackers`, one entry for each: the player the creature was declared as attacking, or the controller of the planeswalker it was declared as
   * attacking; null for a creature that attacks a battle (CR 508.1b, 506.3), which is neither (`attackingYourOpponents`).
   */
  readonly attackersAt?: readonly (SeatId | null)[];
  /**
   * For `attackBatch`: as `attackers`, one entry for each: the player the creature was declared as attacking as a player, null for a creature that attacks a planeswalker or a battle
   * (CR 508.1b: an attack on a planeswalker is not an attack on its controller). What "attacks you with two or more creatures" counts (`attackedYou` with `atLeast`).
   */
  readonly attackersAtPlayer?: readonly (SeatId | null)[];
}

/** The controller of a damage source, as it is or as it last was (CR 113.7a); null when unknown. */
function controllerOfSource(state: GameState, source: ObjectId): SeatId | null {
  const live = state.objects[source];
  if (live !== undefined) return controllerOf(state, live);
  return state.lki[source]?.object.controller ?? null; // stored controller: frozen as it left (`recordLki`)
}

/**
 * The player the event is about, for the pending trigger. The player of the beginning of a step is the active player (the Bruna deck, "that player" of
 * "at the beginning of each opponent's end step"): it is kept only for an ability that reads it, so the other step triggers stay as they were.
 */
function eventPlayer(ability: Ability, occ: Occurrence): { readonly player?: SeatId } {
  const kind = ability.kind === 'triggered' ? ability.trigger.kind : null;
  const ofStep = kind === 'step' || kind === 'upkeep' || kind === 'endStep';
  return occ.player === undefined || (ofStep && !readsTriggerPlayer(ability))
    ? {}
    : { player: occ.player };
}

/**
 * CR 603.3d (D-513): a target slot that takes "up to X" targets, X being the number the trigger event carries (`TargetSpec.upToTriggerAmount`), is written as
 * the bounds it has this time (none to `amount`). Null when `amount` is 0: an ability with up to 0 targets and nothing else to do does nothing, so it is not put on the stack.
 */
function withTriggerAmount(
  state: GameState,
  ability: TriggeredAbility,
  amount: number,
  ctx: SelectContext,
): TriggeredAbility | null {
  if (
    !ability.targets?.some(
      (spec) => spec.upToTriggerAmount === true || spec.upToAmount !== undefined,
    )
  ) {
    return ability;
  }
  // CR 107.3c, 603.3d: "up to X target ..., where X is the number of opponents you have": X is what the text says, as the ability is put on the stack.
  const counts = ability.targets.map((spec) =>
    spec.upToTriggerAmount === true
      ? amount
      : spec.upToAmount === undefined
        ? null
        : amountOf(state, spec.upToAmount, ctx, []),
  );
  if (counts.some((n) => n !== null && n <= 0)) return null;
  return {
    ...ability,
    targets: ability.targets.map((spec, i) => {
      const n = counts[i];
      if (n === null || n === undefined) return spec;
      const { upToTriggerAmount: _fixed, upToAmount: _amount, ...rest } = spec;
      return { ...rest, min: 0, max: n };
    }),
  };
}

/**
 * CR 122.6 (Bold Plagiarist, Captain Marvel, Apex Avenger): the `addCounters` of the ability that takes "the same kind of counters" gets the kind the event put on, also when "you may" asks
 * for it (`may`) or it is one instruction of several (`sequence`).
 */
function withCounterKind(ability: TriggeredAbility, counter: string): TriggeredAbility {
  const fix = (e: Effect): Effect => {
    if (e.kind === 'addCounters' && e.counterOfTrigger === true) return { ...e, counter };
    if (e.kind === 'may') return { ...e, effect: fix(e.effect) };
    if (e.kind === 'sequence') return { ...e, effects: e.effects.map(fix) };
    return e;
  };
  return { ...ability, effect: fix(ability.effect) };
}

/**
 * Whether the loss of life that `events[index]` (a `lifeChanged` downward) tells of is the first of its player in the turn (CR 603.2: "for the first time each turn"
 * counts the player's losses). `state` already holds every loss of these events, so the life lost before them is what it records less their total; the losses
 * of these events that come before this one count as earlier ones.
 */
function isFirstLifeLoss(state: GameState, events: readonly GameEvent[], index: number): boolean {
  const event = events[index];
  if (event?.kind !== 'lifeChanged') return false;
  const lostIn = (e: GameEvent): number =>
    e.kind === 'lifeChanged' && e.seat === event.seat && e.to < e.from ? e.from - e.to : 0;
  const inBatch = events.reduce((sum, e) => sum + lostIn(e), 0);
  const earlierInBatch = events.slice(0, index).reduce((sum, e) => sum + lostIn(e), 0);
  const before = getSeat(state, event.seat).lifeLostThisTurn - inBatch;
  return before + earlierInBatch <= 0;
}

/**
 * Whether the surveil that `events[index]` (a `surveiled`) tells of is the first of its player in the turn (CR 603.2: "for the first time each turn" counts the player's surveils).
 * `state` already holds every surveil of these events in its turn log, so the surveils before them are what it records less their number; the surveils of these events that come
 * before this one count as earlier ones.
 */
function isFirstSurveil(state: GameState, events: readonly GameEvent[], index: number): boolean {
  const event = events[index];
  if (event?.kind !== 'surveiled') return false;
  const by = (e: GameEvent): number => (e.kind === 'surveiled' && e.seat === event.seat ? 1 : 0);
  const inBatch = events.reduce((sum, e) => sum + by(e), 0);
  const earlierInBatch = events.slice(0, index).reduce((sum, e) => sum + by(e), 0);
  const recorded = (state.turnLog.surveils ?? []).filter((s) => s === event.seat).length;
  return recorded - inBatch + earlierInBatch <= 0;
}

/**
 * CR 701.17a: the cards among `cards` (as the objects they became in the graveyard) that a `milled` trigger's filter names, as each is in the graveyard (or as it last was); all of them
 * when the trigger names no filter. The filter names a kind of card only (`validateCard`), so whose ability it is does not matter.
 */
function milledNamed(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'milled' }>,
  cards: readonly ObjectId[],
  seat: SeatId,
): ObjectId[] {
  const filter = trigger.filter;
  if (filter === undefined) return [...cards];
  return cards.filter((id) => {
    const card = objectOrLki(state, id);
    return (
      card !== null &&
      matchesFilter(state, card, { ...filter, zone: card.zone }, { controller: seat, source: id })
    );
  });
}

/** The trigger occurrences an event contains for a trigger kind. */
/** CR 603.6a (Infinite Reflection): the creature `id` is attached to, what "that creature" of an `attachedToCreature` trigger names; undefined for none. */
function creatureHostOf(state: GameState, id: ObjectId): ObjectId | undefined {
  const at = state.objects[id]?.attachedTo;
  const host = at == null ? undefined : state.objects[at];
  return host?.zone === 'battlefield' && derive(state, host).types.includes('creature')
    ? host.id
    : undefined;
}

/** The occurrence of a token that enters, for an enters trigger; none for an `attachedToCreature` trigger of a token that enters attached to no creature. */
function tokenEntryOccurrence(
  state: GameState,
  trigger: Trigger,
  token: ObjectId,
  seat: SeatId,
): Occurrence[] {
  const occurrence = { subject: token, seat, player: seat };
  if (trigger.kind !== 'entersBattlefield' || trigger.attachedToCreature !== true) {
    return [occurrence];
  }
  const host = creatureHostOf(state, token);
  return host === undefined ? [] : [{ ...occurrence, attachedHost: host }];
}

function occurrences(
  state: GameState,
  trigger: Trigger,
  event: GameEvent,
  lore: { readonly before: number; readonly after: number } | null,
  batch: {
    readonly events: readonly GameEvent[];
    readonly index: number;
    /** The controller of the permanent whose ability is asked about (`entryDoesNotTrigger`); absent for an ability that is not of a permanent. */
    readonly abilityOf?: SeatId;
  } = {
    events: [event],
    index: 0,
  },
): Occurrence[] {
  // CR 603.6a (`entersDontTrigger`): an entry that causes no ability to trigger is no occurrence of an entering trigger.
  if (
    (trigger.kind === 'entersBattlefield' ||
      trigger.kind === 'entersBatch' ||
      trigger.kind === 'landfall') &&
    (event.kind === 'zoneChanged' || event.kind === 'tokenCreated')
  ) {
    const entering = event.kind === 'zoneChanged' ? event.to : event.object;
    if (
      (event.kind === 'tokenCreated' || event.toZone === 'battlefield') &&
      entryDoesNotTrigger(state, entering, batch.events, batch.index, batch.abilityOf)
    ) {
      return [];
    }
  }
  switch (trigger.kind) {
    case 'entersBattlefield':
    case 'landfall':
      // CR 603.6a. A token entering has no previous object, so it has its own event. The player the event is about (`triggerPlayer`, D-229:
      // "that player controls more lands than you") is whoever controls the permanent as it enters.
      // D-277 (CR 712.21): the second card of a melded permanent is not another permanent entering.
      if (
        event.kind === 'zoneChanged' &&
        event.toZone === 'battlefield' &&
        event.component !== true
      ) {
        // Issue 102 (River Kelpie, CR 603.6a, 400.7): "enters from a graveyard": the zone the permanent moved from.
        if (
          trigger.kind === 'entersBattlefield' &&
          trigger.fromGraveyard === true &&
          event.fromZone !== 'graveyard'
        ) {
          return [];
        }
        // CR 603.6a, 400.7, 406.1 (Faldorn): "enters from exile": the zone the permanent moved from.
        if (
          trigger.kind === 'entersBattlefield' &&
          trigger.fromExile === true &&
          event.fromZone !== 'exile'
        ) {
          return [];
        }
        const entered = state.objects[event.to];
        // Infinite Reflection (CR 303.4, 603.6a): "enters attached to a creature": the creature it is attached to as it enters is what "that creature" names.
        const host =
          trigger.kind === 'entersBattlefield' && trigger.attachedToCreature === true
            ? creatureHostOf(state, event.to)
            : undefined;
        if (
          trigger.kind === 'entersBattlefield' &&
          trigger.attachedToCreature === true &&
          host === undefined
        ) {
          return [];
        }
        return [
          {
            ...(host === undefined ? {} : { attachedHost: host }),
            subject: event.to,
            seat: null,
            ...(entered === undefined ? {} : { player: controllerOf(state, entered) }),
            // CR 603.6a, 400.7 (The Lost and the Damned): "enters from anywhere other than your hand": the zone it moved from, read for the controller of each ability.
            ...(trigger.kind === 'entersBattlefield' &&
            (trigger.notFromYourHand === true || trigger.fromYourHand === true)
              ? { fromZone: event.fromZone }
              : {}),
          },
        ];
      }
      // A token was never in a graveyard (issue 102), nor in a hand (Thousand-Faced Shadow).
      return event.kind === 'tokenCreated' &&
        !(
          trigger.kind === 'entersBattlefield' &&
          (trigger.fromGraveyard === true ||
            trigger.fromExile === true ||
            trigger.fromYourHand === true)
        )
        ? tokenEntryOccurrence(state, trigger, event.object, event.seat)
        : [];
    case 'entersBatch':
      // CR 603.2c, 603.6a (D-218): every permanent that enters in these events is an occurrence; `findTriggers` keeps the first one that the filter names.
      if (
        event.kind === 'zoneChanged' &&
        event.toZone === 'battlefield' &&
        event.component !== true
      ) {
        // CR 603.4, 601.2a (Twilight Diviner): "if they entered or were cast from a graveyard": the zone this permanent came from, or the zone its spell was cast from.
        if (
          trigger.fromGraveyard === true &&
          event.fromZone !== 'graveyard' &&
          state.objects[event.to]?.castFrom !== 'graveyard'
        ) {
          return [];
        }
        // CR 305.1 (Deep Gnome Terramancer): "without being played": the land was put onto the battlefield by an effect, so no `landPlayed` event names it.
        if (
          trigger.notPlayed === true &&
          batch.events.some((e) => e.kind === 'landPlayed' && e.object === event.to)
        ) {
          return [];
        }
        return [{ subject: event.to, seat: null }];
      }
      // A token was never in a graveyard, and was not cast.
      return event.kind === 'tokenCreated' && trigger.fromGraveyard !== true
        ? [{ subject: event.object, seat: event.seat }]
        : [];
    case 'dies':
      return event.kind === 'died' ? [{ subject: event.object, seat: null }] : [];
    case 'destroyedByEffect':
      // CR 701.8a: the permanent as it was (its last-known information) and the controller of what destroyed it. D-277 (CR 712.21): one event for a melded permanent.
      return event.kind === 'zoneChanged' &&
        event.fromZone === 'battlefield' &&
        event.destroyedBy !== undefined &&
        event.component !== true
        ? [{ subject: event.from, seat: event.destroyedBy, player: event.destroyedBy }]
        : [];
    case 'attacks':
      if (event.kind !== 'attackersDeclared') return [];
      // CR 506.5, 702.83b: a creature attacks alone if it is the only creature declared as an attacker.
      if (trigger.alone === true && event.attackers.length !== 1) return [];
      return event.attackers.map((a) => ({
        subject: a.object,
        seat: event.seat,
        attackTarget: a.target,
        player: event.seat,
        // CR 508.6: the player this creature attacks (not a planeswalker or battle), what "that player" of an `at: 'opponent'` trigger is.
        ...(a.target.kind === 'player' ? { attacked: [a.target.seat] } : {}),
      }));
    case 'castSpell':
      // CR 707.10, 603.2 (Parnesse, the Subtle Brush): "Whenever you copy a spell": a copy of a spell put onto the stack, not a spell that was cast; the spell it is a copy of is the subject.
      if (trigger.copiedOnly === true) {
        return event.kind === 'spellCopied' && state.objects[event.copy]?.stack?.kind === 'spell'
          ? [
              {
                subject: event.original,
                seat: event.seat,
                player: event.seat,
                targetCount: state.objects[event.copy]?.stack?.chosenTargets.length ?? 0,
              },
            ]
          : [];
      }
      // D-218 (CR 707.10): a copy put onto the stack is not cast, but "cast or copy" counts it, under the control of the player who has it.
      // A copy of an ability (`spellCopied` of an ability, Unbound Flourishing) is no spell: "cast or copy a spell" does not see it.
      if (
        trigger.orCopy === true &&
        event.kind === 'spellCopied' &&
        state.objects[event.copy]?.stack?.kind === 'spell'
      ) {
        return [
          {
            subject: event.copy,
            seat: event.seat,
            player: event.seat,
            targetCount: state.objects[event.copy]?.stack?.chosenTargets.length ?? 0,
          },
        ];
      }
      return event.kind === 'spellCast'
        ? [
            {
              subject: event.object,
              seat: event.seat,
              player: event.seat,
              nth: event.nth,
              targetCount: event.targetCount,
              ...(event.viaLibrary === undefined ? {} : { viaLibrary: event.viaLibrary }),
            },
          ]
        : [];
    case 'cycled':
      // CR 702.29c (D-179): the card that was cycled, where it wound up.
      return event.kind === 'cycled'
        ? [
            {
              subject: event.object,
              seat: event.seat,
              player: event.seat,
              // The X of the cycling cost, for `triggerCycleX` (Shark Typhoon).
              ...(event.x === undefined ? {} : { damage: event.x }),
            },
          ]
        : [];
    case 'cyclesCard':
      // CR 702.29a, 702.29c, 603.2: the card that was cycled, where it wound up, by the player who cycled it.
      return event.kind === 'cycled'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'enlists':
      // CR 702.154a, 607.2h, 603.12: the creature that enlisted a creature as it attacked, with the ability linked to its enlist ability.
      return event.kind === 'enlisted'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'exerted':
      // CR 701.43d, 603.12: the creature that was exerted as it attacked, with the ability linked to its exert ability.
      return event.kind === 'exerted'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'blocks':
      // CR 509.1g, 702.45a: one occurrence for each creature declared as a blocker.
      // CR 509.3b (Brimaz): "blocks a creature" is one occurrence for each attacker a blocker blocks, which `triggerSources` names.
      if (event.kind !== 'blockersDeclared') return [];
      return trigger.blocksCreature === true
        ? event.blocks.map((b) => ({ subject: b.blocker, seat: event.seat, blocked: b.attacker }))
        : event.blocks.map((b) => ({ subject: b.blocker, seat: event.seat }));
    case 'becomesBlocked':
      // CR 509.1h: an attacking creature becomes blocked once, however many creatures block it.
      // CR 509.3c: also by a creature put onto the battlefield blocking it, only if it was an unblocked creature then (`newlyBlocked`).
      if (event.kind === 'enteredBlocking') {
        return event.newlyBlocked.map((attacker) => ({ subject: attacker, seat: null }));
      }
      return event.kind === 'blockersDeclared'
        ? [...new Set(event.blocks.map((b) => b.attacker))].map((attacker) => ({
            subject: attacker,
            seat: null,
          }))
        : [];
    case 'becomesUnblocked': {
      // CR 509.1h, 603.2: as the declaration of blockers is made (the event is made with none declared too), each creature attacking a player or a planeswalker or battle of the
      // declaring player that no creature was declared to block. `blocked` stays true when a blocker leaves later, so such a creature is not unblocked.
      if (event.kind !== 'blockersDeclared') return [];
      const out: Occurrence[] = [];
      for (const a of state.combat?.attackers ?? []) {
        if (a.blocked || attackerDefender(state, a) !== event.seat) continue;
        const creature = state.objects[a.object];
        if (creature === undefined || creature.zone !== 'battlefield') continue;
        out.push({ subject: a.object, seat: null });
      }
      return out;
    }
    case 'becomesBlockedBy':
      // CR 509.3d, 702.25a: an attacking creature becomes blocked by each creature declared as its blocker, once for each of them, and by each creature put onto the battlefield blocking it.
      return event.kind === 'blockersDeclared' || event.kind === 'enteredBlocking'
        ? event.blocks.map((b) => ({ subject: b.attacker, seat: null, blocker: b.blocker }))
        : [];
    case 'step':
      // CR 500.2, 603.2: as the step begins; the active player is the one whose turn it is.
      return event.kind === 'stepBegan' &&
        (event.step === STEP_OF[trigger.step] ||
          (trigger.alsoStep !== undefined && event.step === STEP_OF[trigger.alsoStep]))
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'drawn':
      // CR 121.1: a card drawn; a draw that was replaced (CR 903.9b) has no `cardDrawn` event.
      return event.kind === 'cardDrawn'
        ? [
            {
              subject: event.object,
              seat: event.seat,
              nth: event.nth,
              player: event.seat,
              ...(event.firstInDrawStep === true ? { firstInDrawStep: true as const } : {}),
            },
          ]
        : [];
    case 'dealsCombatDamage':
      // CR 120.2a, 510.2: one occurrence for each source and each object or player it damages. Damage
      // that was prevented entirely has no `damageDealt` event, so it triggers nothing (CR 603.2g).
      return event.kind === 'damageDealt' && event.combat
        ? [
            {
              subject: event.source,
              seat: null,
              damaged: event.to,
              damage: event.amount,
              ...(event.to.kind === 'player' ? { player: event.to.seat } : {}),
            },
          ]
        : [];
    case 'dealsDamage':
      // CR 120.2, 603.2c: damage of any kind to a player (`to: 'any'`: to any object or player), once for each source and each recipient; damage prevented entirely, or 0, has no `damageDealt` event (CR 603.2g).
      return event.kind === 'damageDealt' &&
        (event.to.kind === 'player' || trigger.to === 'any' || trigger.to === 'creature') &&
        event.amount > 0
        ? [
            {
              subject: event.source,
              seat: null,
              damaged: event.to,
              damage: event.amount,
              ...(event.to.kind === 'player' ? { player: event.to.seat } : {}),
            },
          ]
        : [];
    case 'dealtDamageToPlayer':
      // CR 120.2, 603.2c, 603.2g: damage of any kind to a player, once for each source and each player; damage prevented entirely, or 0, has no `damageDealt` event.
      return event.kind === 'damageDealt' && event.to.kind === 'player' && event.amount > 0
        ? [
            {
              subject: event.source,
              seat: null,
              damaged: event.to,
              damage: event.amount,
              player: event.to.seat,
            },
          ]
        : [];
    case 'damageToPlayerPrevented':
      // CR 615.6, 603.2c: damage that would be dealt to a player and was prevented, once for each source and each player; `amount` is the part prevented.
      return event.kind === 'damagePrevented' && event.to.kind === 'player' && event.amount > 0
        ? [
            {
              subject: event.source,
              seat: null,
              damaged: event.to,
              damage: event.amount,
              player: event.to.seat,
            },
          ]
        : [];
    case 'noncombatDamageDealt':
      // CR 120.2b, 603.2c (D-333): one occurrence for each source and each player it damages. Damage that was prevented entirely, or is 0, has no
      // `damageDealt` event (CR 603.2g); the controller of the source is read as it is or as it last was (CR 113.7a).
      return event.kind === 'damageDealt' &&
        (!event.combat || trigger.anyDamage === true) &&
        event.to.kind === 'player' &&
        event.amount > 0 &&
        event.amount >= (trigger.atLeast ?? 0)
        ? [
            {
              subject: event.source,
              seat: controllerOfSource(state, event.source),
              damaged: event.to,
              damage: event.amount,
              player: event.to.seat,
            },
          ]
        : [];
    case 'dealtDamage':
      // CR 120.3, 603.2 (D-133): one occurrence for each source that damages a permanent, when the damage is dealt.
      // The controller of the source is the player "that creature's controller" names.
      // CR 120.10 (excess damage): the occurrence is only damage that was more than lethal, and its amount is the excess.
      return event.kind === 'damageDealt' &&
        event.to.kind === 'object' &&
        (trigger.combat !== true || event.combat) &&
        (trigger.noncombat !== true || !event.combat) &&
        (trigger.excess !== true || (event.excess ?? 0) > 0) &&
        (trigger.firstTimeEachTurn !== true || event.first === true)
        ? [
            {
              subject: event.to.id,
              seat: null,
              // CR 113.7a (Vraska the Unseen): the source of the damage, which `by` reads and `triggerSources` names in the effect.
              ...(trigger.by === undefined ? {} : { damageSource: event.source }),
              damage: trigger.excess === true ? (event.excess ?? 0) : event.amount,
              ...(controllerOfSource(state, event.source) === null
                ? {}
                : { player: controllerOfSource(state, event.source) as SeatId }),
            },
          ]
        : [];
    case 'leavesBattlefield':
      // CR 603.6c: a permanent moved from the battlefield to another zone (a token too), or left the game with its owner (no zone: an ability that names one does not see it).
      // D-277 (CR 712.21): one melded permanent leaves, however many cards it becomes.
      return leftBattlefieldOccurrences(event);
    case 'upkeep':
      return event.kind === 'stepBegan' && event.step === 'upkeep'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'endStep':
      return event.kind === 'stepBegan' && event.step === 'end'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'permanentSacrificed':
      return event.kind === 'sacrificed'
        ? [{ subject: event.permanent, seat: event.controller, player: event.controller }]
        : [];
    case 'becomesAttached':
      // CR 701.3, 303.4f (Siona): the Aura or Equipment that became attached, and the permanent it became attached to.
      return event.kind === 'attached'
        ? [{ subject: event.object, seat: null, host: event.to }]
        : [];
    case 'becomesUnattached':
      // CR 701.3d (Grafted Exoskeleton): the permanent it stopped being attached to is the subject; the Equipment is the one with the ability.
      return event.kind === 'unattached'
        ? [{ subject: event.from, seat: null, attachment: event.object }]
        : [];
    case 'becomesTapped':
      // CR 701.26a, 508.1f (D-510): the permanent that went from untapped to tapped, the player who tapped it (none when no player did) and whether it was declared as an attacker.
      return event.kind === 'tapped'
        ? [
            {
              subject: event.object,
              seat: event.by ?? null,
              ...(event.attacker === true ? { attacker: true as const } : {}),
            },
          ]
        : [];
    case 'ownShuffle':
      // CR 603.2, 701.24 (Widespread Panic): the spell or ability that made the shuffle is controlled by the player who shuffled.
      return event.kind === 'libraryShuffled' && event.by === event.seat
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'scries':
      // CR 701.22 (D-513): the player who scried; the cards looked at are what the number of the trigger is.
      return event.kind === 'scried'
        ? [
            {
              subject: null,
              seat: event.seat,
              player: event.seat,
              damage: event.top + event.bottom,
            },
          ]
        : [];
    case 'searchesLibrary':
      return event.kind === 'librarySearched' && event.of === undefined
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'surveils':
      // CR 701.25 (Galadriel group 1): the player who surveilled, as for a scry; the cards looked at are those put into the graveyard and those put back on top.
      return event.kind === 'surveiled'
        ? [
            {
              subject: null,
              seat: event.seat,
              player: event.seat,
              damage: event.top + event.toGraveyard,
              firstSurveil: isFirstSurveil(state, batch.events, batch.index),
            },
          ]
        : [];
    case 'milled': {
      if (event.kind !== 'milled') return [];
      // CR 603.2c ("Whenever one or more nonland cards are milled", Mirelurk Queen): one occurrence for the cards every player milled in this batch of events, at the first of them.
      if (trigger.together === true) {
        if (batch.events.findIndex((e) => e.kind === 'milled') !== batch.index) return [];
        const cards = batch.events.flatMap((e) => (e.kind === 'milled' ? e.objects : []));
        const named = milledNamed(state, trigger, cards, event.seat);
        return [
          { subject: null, seat: event.seat, player: event.seat, cards, damage: named.length },
        ];
      }
      // CR 603.2c ("Whenever a player mills a nonland card", Glowing One): each card the filter names is an event of its own.
      if (trigger.perCard === true) {
        return milledNamed(state, trigger, event.objects, event.seat).map((card) => ({
          subject: null,
          seat: event.seat,
          player: event.seat,
          cards: [card],
          damage: 1,
        }));
      }
      // CR 701.17a, 603.2c: one occurrence for the cards one player milled in one instruction; the filter reads them in `matches`, and the cards it names are "that many".
      return [
        {
          subject: null,
          seat: event.seat,
          player: event.seat,
          cards: event.objects,
          damage: milledNamed(state, trigger, event.objects, event.seat).length,
        },
      ];
    }
    case 'rollsHighest':
      // CR 706.1a, 706.2 (Galadriel group 3): a die rolled whose natural result is the highest its sides allow (the engine has no modifier of a roll, so the result is natural).
      return event.kind === 'dieRolled' && event.result === event.sides
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'rollsAtLeast':
      // CR 706.1, 706.2 (Mr. House): a die rolled whose natural result is at least the number; the result is what "that much" reads.
      return event.kind === 'dieRolled' && event.result >= trigger.min
        ? [{ subject: null, seat: event.seat, player: event.seat, damage: event.result }]
        : [];
    case 'rollsDice':
      // CR 706.1, 603.2 (Vrondiss): one occurrence for a roll of one or more dice, whatever the number of dice (`diceRolled`; ignored dice, CR 706.6, are not in it).
      return event.kind === 'diceRolled'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'winsCoinFlip':
      // CR 705.2 (Setzer): the player who flipped the coin and whose call matched the result.
      // "Whenever you lose a coin flip" (Karplusan Minotaur): the flip whose call did not match.
      return event.kind === 'coinFlipped' &&
        event.won !== null &&
        event.won !== (trigger.lost === true)
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'becomesMonarch':
      // CR 725.3 (Custodi Lich): the player the designation moved to.
      return event.kind === 'monarchChanged' && event.to !== null
        ? [{ subject: null, seat: event.to, player: event.to }]
        : [];
    case 'winsClash':
      // CR 701.30d (Marvo, Deep Operative): the player who won the clash.
      return event.kind === 'clashWon'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'revealsDrawn':
      // CR 701.20a (Inquisitor Eisenhorn): the player who revealed the card as they drew it; the card is what the filter reads.
      return event.kind === 'drawRevealed'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'finalChapterResolves':
      // CR 714.2d (Narci, Fable Singer): the Saga whose final chapter ability finished resolving.
      return event.kind === 'chapterAbilityResolved' && event.final
        ? [{ subject: event.object, seat: null }]
        : [];
    case 'transforms':
      // CR 701.27e: the permanent that transformed (the same object, other face up).
      return event.kind === 'transformed' ? [{ subject: event.object, seat: null }] : [];
    case 'mutates':
      // CR 702.140d: the merged permanent a mutating creature spell merged with (the same object as before, CR 730.2b).
      return event.kind === 'mutated' ? [{ subject: event.object, seat: null }] : [];
    case 'becomesCrewed':
      // CR 702.122e: the Vehicle whose crew ability resolved.
      return event.kind === 'becameCrewed' ? [{ subject: event.object, seat: null }] : [];
    case 'becomesMonstrous':
      // CR 701.37a, 701.37b: the permanent that became monstrous.
      return event.kind === 'becameMonstrous' ? [{ subject: event.object, seat: null }] : [];
    case 'becomesRenowned':
      // CR 702.112a, 702.112b: the creature that became renowned.
      return event.kind === 'becameRenowned' ? [{ subject: event.object, seat: null }] : [];
    case 'fights':
      // CR 701.14a (Fight): each of the two creatures that fought is an occurrence, so "a creature you control fights" triggers once for each of mine.
      return event.kind === 'fought'
        ? event.objects.map((subject) => ({ subject, seat: null }))
        : [];
    case 'explores':
      // CR 701.44a (Explore): the permanent that explored, with the card it revealed as `revealed`.
      return event.kind === 'explored'
        ? [{ subject: event.object, seat: null, revealed: event.revealed }]
        : [];
    case 'connives':
      // CR 701.50f (Connive): the permanent that connived, as it is or as it was when it had left the battlefield (CR 701.50b); the seat is the player who controlled it.
      return event.kind === 'connived' ? [{ subject: event.object, seat: event.seat }] : [];
    case 'evolves':
      // CR 702.100b (Evolve): the creature that evolved, as it is now; the seat is the player who controlled the evolve ability.
      return event.kind === 'evolved' ? [{ subject: event.object, seat: event.seat }] : [];
    case 'turnedFaceUp':
      // CR 701.40b, 708.8: the permanent that was turned face up (the same object, now face up), by the player who took the special action.
      return event.kind === 'turnedFaceUp' ? [{ subject: event.object, seat: event.seat }] : [];
    case 'becomesUntapped':
      // CR 603.2e (D-206): a permanent that untaps (the untap step or an effect); a stun counter that stops it (CR 122.1d) makes no `untapped` event.
      return event.kind === 'untapped' ? [{ subject: event.object, seat: null }] : [];
    case 'discarded':
      // CR 701.9a (D-206): the card is the object it became in the graveyard (or exile, for madness), so the ability may name it.
      if (event.kind !== 'discarded' || event.to === null) return [];
      // A card put into a library instead is in a hidden zone, where no ability finds "that card" (CR 400.7j): the subject is the id it left. A filter reads it only if it was shown (CR 701.9c).
      return [
        event.toLibrary === true
          ? {
              subject: event.object,
              seat: event.seat,
              player: event.seat,
              ...(event.shown === true ? { card: event.to } : { unknown: true as const }),
            }
          : { subject: event.to, seat: event.seat, player: event.seat },
      ];
    case 'diesBatch':
      // CR 603.10a, 603.2c (D-206): every creature that died in these events is an occurrence; `findTriggers` keeps the first one that the filter names.
      return event.kind === 'died' ? [{ subject: event.object, seat: null }] : [];
    case 'leavesBatch':
      // CR 603.2c, 603.6c (Oni-Cult Anvil): every permanent that left the battlefield in these events is an occurrence; `findTriggers` keeps the first one that the filter names.
      // D-277 (CR 712.21): one melded permanent leaves, however many cards it becomes.
      return leftBattlefieldOccurrences(event);
    case 'leftGraveyard':
      // CR 400.7, 603.2c (D-229): a card that left a graveyard for another zone, by the player who owns it ("your graveyard"); the card as it was there is what a filter reads.
      return event.kind === 'zoneChanged' &&
        event.fromZone === 'graveyard' &&
        event.toZone !== 'graveyard' &&
        event.card !== null
        ? [{ subject: null, seat: state.cards[event.card]?.owner ?? null, card: event.from }]
        : [];
    case 'exploits':
      // CR 702.110b (Exploit): the creature whose exploit ability had its controller sacrifice a creature; the creature itself is the subject.
      return event.kind === 'exploited' ? [{ subject: event.creature, seat: event.seat }] : [];
    case 'creatureExploits':
      // CR 702.110b: any creature whose exploit ability had its controller sacrifice a creature; the creature is the subject, its controller the seat.
      return event.kind === 'exploited' ? [{ subject: event.creature, seat: event.seat }] : [];
    case 'gainsControlOfThis':
      // CR 613.1b, 110.2 (Risky Move): the permanent that changed controller and the player it went to; one that did not change hands is no event.
      return event.kind === 'controlChanged' && event.from !== event.to
        ? [{ subject: event.object, seat: event.to }]
        : [];
    case 'losesControlOfThis':
      // CR 613.1b, 110.2 (Khârn the Betrayer): the permanent that changed controller and the player it passed from, who is "you" of the ability. The event is made only for a permanent on the battlefield.
      return event.kind === 'controlChanged' && event.from !== event.to
        ? [{ subject: event.object, seat: event.from }]
        : [];
    case 'doorUnlocked':
      // CR 709.5h: a half of a Room was given its unlocked designation, by the player who unlocked it; `door` is which half.
      return event.kind === 'doorUnlocked'
        ? [{ subject: event.object, seat: event.seat, door: event.door }]
        : [];
    case 'roomFullyUnlocked': {
      // CR 709.5i, 709.5h: a half was unlocked and the Room has both unlocked designations now (the other half was unlocked before, or both were given at once).
      if (event.kind !== 'doorUnlocked') return [];
      const unlocked = state.objects[event.object]?.unlockedDoors ?? [];
      return unlocked.includes(0) && unlocked.includes(1)
        ? [{ subject: event.object, seat: event.seat, door: event.door }]
        : [];
    }
    case 'putIntoGraveyard':
      // CR 603.2, 404.1: a card (never a token) put into a graveyard from another zone, by the player who owns it ("your graveyard"); `from` is the zone it came from.
      return event.kind === 'zoneChanged' &&
        event.toZone === 'graveyard' &&
        event.fromZone !== 'graveyard' &&
        (trigger.from === 'anywhere' ||
          (trigger.from === 'library'
            ? event.fromZone === 'library'
            : trigger.from === 'handOrLibrary'
              ? event.fromZone === 'library' || event.fromZone === 'hand'
              : event.fromZone !== 'battlefield')) &&
        event.card !== null
        ? [{ subject: event.to, seat: state.cards[event.card]?.owner ?? null }]
        : [];
    case 'exiledFromLibraryOrGraveyard':
      // CR 400.7, 603.2c (D-229): a card put into exile from its owner's library or graveyard, by the player who owns it.
      return event.kind === 'zoneChanged' &&
        event.toZone === 'exile' &&
        (event.fromZone === 'library' || event.fromZone === 'graveyard') &&
        event.card !== null
        ? [{ subject: null, seat: state.cards[event.card]?.owner ?? null }]
        : [];
    case 'commanderToCommandZone':
      // CR 903.9, 400.7 (Myth Unbound): a commander card put into the command zone from another zone; the seat is its owner, who must be the controller of the ability.
      return event.kind === 'commanderMovedToCommandZone'
        ? [{ subject: null, seat: state.cards[event.card]?.owner ?? null }]
        : [];
    case 'phasedOutBatch':
      // CR 702.26, 603.2c: each permanent that phased out; `findTriggers` keeps the first.
      return event.kind === 'phasedOut'
        ? event.objects.map((card) => ({ subject: null, seat: null, card }))
        : [];
    case 'exiledBatch': {
      // CR 603.2c, 400.7, 406.1 (Hero of Bretagard, Ranar the Ever-Watchful): a card put into exile from its owner's hand, and a permanent a spell or ability exiled from the battlefield (the seat
      // is the controller of that spell or ability). Every one is an occurrence; `findTriggers` keeps the first and counts them all.
      if (event.kind !== 'zoneChanged' || event.toZone !== 'exile' || event.component === true) {
        return [];
      }
      // The War Doctor (CR 406.1): any card, from anywhere.
      if (trigger.otherCards === true) {
        return event.card === null ? [] : [{ subject: null, seat: null, card: event.to }];
      }
      if (trigger.fromYourHand === true && event.fromZone === 'hand' && event.card !== null) {
        return [{ subject: null, seat: state.cards[event.card]?.owner ?? null, card: event.to }];
      }
      return trigger.permanentsByYou === true &&
        event.fromZone === 'battlefield' &&
        event.causedBy !== undefined
        ? [{ subject: null, seat: event.causedBy, card: event.to }]
        : [];
    }
    case 'tapsForMana':
      // CR 106.12, 603.2 (D-189): the permanent tapped for mana (gone already when it was sacrificed as part of the ability: its last-known
      // information is read) and the player who tapped it.
      // The colors of the mana it made travel as the number of the event (`manaColorMask`), for "shares a color with the mana that land produced" (C.A.M.P.).
      return event.kind === 'tappedForMana'
        ? [
            {
              subject: event.object,
              seat: event.seat,
              player: event.seat,
              ...(event.produced === undefined ? {} : { damage: manaColorMask(event.produced) }),
            },
          ]
        : [];
    case 'crimeCommitted':
      // CR 700.13 (D-464): the spell or ability that committed the crime is the subject, the player who put it on the stack the player.
      return event.kind === 'crimeCommitted'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'proliferates':
      // CR 701.34a: the player who proliferated; there is no subject.
      return event.kind === 'proliferated'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'givesGift':
      // CR 702.174c: the spell or gift ability that gave the gift is the subject, the player who gave it the player.
      return event.kind === 'giftGiven'
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'entersCausesTrigger':
      // CR 603.2, 603.6a (Aboleth Spawn): the triggered ability on the stack is the subject, the permanent that entered (its source) is what the filter reads; the player is the one who
      // controls it, which is the controller of the ability it caused.
      return event.kind === 'abilityTriggered' && event.entered !== undefined
        ? [{ subject: event.stackObject, seat: event.seat, entered: event.entered }]
        : [];
    case 'attacksCausesTrigger':
      // CR 508.1m, 603.2 (Firebender Ascension): the triggered ability on the stack is the subject, its controller the player.
      return event.kind === 'abilityTriggered' && event.attacking !== undefined
        ? [{ subject: event.stackObject, seat: event.seat }]
        : [];
    case 'activatesAbility':
      // CR 602.2, 605.1a: an activated ability of a permanent that uses the stack (a mana ability is no such event); the ability on the stack is the subject.
      // `anySource` (Unbound Flourishing, "activate an ability"): an ability of a card in a hand or a graveyard counts as well.
      // `ninjutsu` (Satoru Umezawa, CR 702.49a, 702.49d): a ninjutsu ability works from the hand or the command zone, never from the battlefield.
      return event.kind === 'abilityActivated' &&
        (event.fromBattlefield === true ||
          trigger.anySource === true ||
          trigger.ninjutsu === true) &&
        event.stackObject !== null
        ? [
            {
              subject: event.stackObject,
              seat: event.seat,
              player: event.seat,
              // CR 119.4, 602.2b (Verrak): the life the cost paid, which "that much" reads as `triggerDamage`.
              ...(trigger.lifePaidAsCost === true
                ? { damage: state.objects[event.stackObject]?.stack?.lifePaidAsCost ?? 0 }
                : {}),
            },
          ]
        : [];
    case 'playsCard':
      // CR 305.1, 601.2: a land played (the land is the subject, as it is on the battlefield) or a spell cast (as it is on the stack), by the player the event names.
      // Urianger Augurelt: "from exile": the zone a land was played from (only recorded when it is not the hand) or a spell was cast from.
      if (event.kind === 'landPlayed') {
        return [
          {
            subject: event.object,
            seat: event.seat,
            player: event.seat,
            fromZone: event.fromZone ?? 'hand',
            landPlay: true,
            ...(event.viaLinkedExile === undefined ? {} : { viaLinkedExile: event.viaLinkedExile }),
          },
        ];
      }
      return event.kind === 'spellCast'
        ? [
            {
              subject: event.object,
              seat: event.seat,
              player: event.seat,
              fromZone: event.fromZone,
              ...(event.viaLinkedExile === undefined
                ? {}
                : { viaLinkedExile: event.viaLinkedExile }),
            },
          ]
        : [];
    case 'losesGame':
      // CR 104.3, 603.2 (Share the Spoils): the player who lost the game, for whatever reason; one occurrence for each player.
      return event.kind === 'playerLost'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'tokenCreated':
      // CR 111.2 (D-465): a token enters under the control of the player who creates it; one occurrence for each token.
      // "For the first time each turn" (Akim, the Soaring Wind): only the token that is the player's first of the turn.
      return event.kind === 'tokenCreated' &&
        (trigger.firstTimeEachTurn !== true || event.firstOfTurn === true)
        ? [{ subject: event.object, seat: event.seat, player: event.seat }]
        : [];
    case 'choosesTargets': {
      // Psychic Battle (CR 601.2c, 603.2c): once for each spell or ability that chose targets, at its first target; a target that was changed is not chosen.
      if ((event.kind !== 'becameTarget' && event.kind !== 'playerBecameTarget') || event.changed) {
        return [];
      }
      const earlier = batch.events
        .slice(0, batch.index)
        .some(
          (e) =>
            (e.kind === 'becameTarget' || e.kind === 'playerBecameTarget') &&
            e.by === event.by &&
            e.changed !== true,
        );
      return earlier ? [] : [{ subject: event.by, seat: event.seat, player: event.seat }];
    }
    case 'becomesTarget':
      // CR 702.21a: the spell or ability is the subject, the permanent it targeted the `target`.
      if (event.kind === 'playerBecameTarget') {
        // "Whenever you or a permanent you control becomes the target": the player is the ability's controller (CR 603.2).
        return trigger.orYou === true
          ? [
              {
                subject: event.by,
                seat: event.seat,
                playerTarget: event.player,
                player: event.seat,
              },
            ]
          : [];
      }
      return event.kind === 'becameTarget'
        ? [
            {
              subject: event.by,
              seat: event.seat,
              target: event.object,
              player: event.seat,
              ...(trigger.batch === true
                ? {
                    earlierTargets: batch.events
                      .slice(0, batch.index)
                      .flatMap((e) =>
                        e.kind === 'becameTarget' && e.by === event.by ? [e.object] : [],
                      ),
                  }
                : {}),
            },
          ]
        : [];
    case 'state':
      // CR 603.8 (D-139): a state trigger has no event: it is found from the state (`rules/state-triggers.ts`).
      return [];
    case 'tappedForMana':
      // CR 605.4 (D-139): a triggered mana ability resolves as the mana ability that triggered it is activated (`rules/mana-triggers.ts`).
      return [];
    case 'combatDamageBatch':
    case 'damageBatch':
      // CR 603.2c (D-139): "one or more": once for the whole batch of damage, found after the events are read (`batchTriggers`).
      return [];
    case 'sourceDealsDamage':
      // CR 120.2, 603.2c, 120.8 (Ghyrson Starn): one occurrence for each source and each recipient, with the amount that was dealt; a batch ("one or more permanents and/or players")
      // is found after the events are read (`sourceDamageBatchTriggers`). Damage that was prevented entirely, or is 0, has no event (CR 603.2g).
      return trigger.batch !== true &&
        event.kind === 'damageDealt' &&
        event.amount > 0 &&
        (trigger.exactly === undefined || event.amount === trigger.exactly)
        ? [
            {
              subject: event.to.kind === 'object' ? event.to.id : null,
              seat: controllerOfSource(state, event.source),
              damaged: event.to,
              damage: event.amount,
              damageSource: event.source,
              ...(event.to.kind === 'player' ? { player: event.to.seat } : {}),
            },
          ]
        : [];
    case 'lifeGained':
      // CR 119.9 (D-149): one occurrence for each gain of life.
      return event.kind === 'lifeGained'
        ? [
            {
              subject: null,
              seat: event.seat,
              player: event.seat,
              gainNth: event.nth,
              // D-256: "that many" is the life gained, after replacement (CR 119.9).
              damage: event.amount,
            },
          ]
        : [];
    case 'investigated':
      // CR 701.16a (issue 128): one occurrence for each time the player investigated.
      return event.kind === 'investigated'
        ? [{ subject: null, seat: event.seat, player: event.seat, gainNth: event.nth }]
        : [];
    case 'energyGained':
      // CR 107.14, 603.2c: "one or more {E}": one occurrence for each getting of energy counters (an `energyChanged` event upward), however many counters.
      return event.kind === 'energyChanged' && event.to > event.from
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'countersPut': {
      // CR 122.6, 603.2c: one occurrence for each permanent or player one putting gave counters to (`rules/counters-put.ts`), found at its first event.
      const put = countersPutAt(state, batch.events, batch.index);
      return put === null ? [] : [{ subject: null, seat: put.by, damage: put.count }];
    }
    case 'lifeLost':
      // CR 119.3: one occurrence for each reduction of a life total (`lifeChanged` downward).
      return event.kind === 'lifeChanged' && event.to < event.from
        ? [
            {
              subject: null,
              seat: event.seat,
              player: event.seat,
              firstLoss: isFirstLifeLoss(state, batch.events, batch.index),
              // CR 119.3: "that many" is the life this event lost.
              damage: event.from - event.to,
            },
          ]
        : [];
    case 'countersAdded':
      // CR 122.6, 122.6a (D-149): counters put on a permanent, by the player who put them.
      // CR 603.2: the singular wording ("whenever a -1/-1 counter is put on") triggers once for each counter put on.
      return event.kind === 'counterAdded'
        ? Array.from({ length: trigger.each === true ? Math.max(event.count, 1) : 1 }, () => ({
            subject: event.object,
            seat: event.by ?? null,
            // CR 122.6 (Bold Plagiarist): "they put" is the player who put these.
            ...(event.by === undefined ? {} : { player: event.by }),
            counter: event.counter,
            countersPut: event.count,
            // CR 122.6 ("you gain that much life"): "that much" is the counters this instance of putting put on, one for each trigger of the singular wording.
            damage: trigger.each === true ? 1 : event.count,
          }))
        : [];
    case 'lastCounterRemoved':
      // CR 702.63a: counters of this kind were taken off a permanent; whether it was the last of them is read against the permanent as it is when the event is noticed.
      return event.kind === 'counterRemoved' && event.counter === trigger.counter && event.count > 0
        ? [{ subject: event.object, seat: null, counter: event.counter }]
        : [];
    case 'countersRemoved':
      // CR 122.1, 603.2: one occurrence for each instance of removing counters (one event), of the kind the trigger names when it names one.
      return event.kind === 'counterRemoved' &&
        event.count > 0 &&
        (trigger.counter === undefined || event.counter === trigger.counter)
        ? [
            {
              subject: event.object,
              seat: null,
              counter: event.counter,
              // CR 120.3c: "that much" is the counters this instance of removing took off (damage over the loyalty removes only the counters there were).
              damage: event.count,
            },
          ]
        : [];
    case 'playerAttacksOpponent': {
      // CR 508.1, 508.6, 603.2c (D-648): once for each player the declaration attacks (a planeswalker or a battle attacked is no player), however many creatures attack them.
      if (event.kind !== 'attackersDeclared') return [];
      const seats = [
        ...new Set(
          event.attackers.flatMap((a) => (a.target.kind === 'player' ? [a.target.seat] : [])),
        ),
      ];
      // CR 603.2c (Jolene, the Plunder Queen): "attacks one or more of your opponents" is one occurrence for the declaration, naming every player attacked.
      if (trigger.oneOrMore === true) {
        return seats.length === 0
          ? []
          : [{ subject: null, seat: event.seat, player: event.seat, attacked: seats }];
      }
      return seats.map((seat) => ({
        subject: null,
        seat: event.seat,
        player: event.seat,
        attacked: [seat],
      }));
    }
    case 'unblockedAttackBatch': {
      // CR 509.1h, 603.2: as the blockers are declared (the event is made with none declared too), once for each player whose attacking creatures attack the
      // declaring player and have no blocker; the creatures are read from the combat after the declaration.
      if (event.kind !== 'blockersDeclared') return [];
      const byController = new Map<SeatId, ObjectId[]>();
      for (const a of state.combat?.attackers ?? []) {
        if (a.blocked || a.target.kind !== 'player' || a.target.seat !== event.seat) continue;
        const creature = state.objects[a.object];
        if (creature === undefined || creature.zone !== 'battlefield') continue;
        const controller = controllerOf(state, creature);
        byController.set(controller, [...(byController.get(controller) ?? []), a.object]);
      }
      return [...byController].map(([controller, attackers]) => ({
        subject: null,
        seat: controller,
        player: controller,
        attackers,
        attacked: [event.seat],
      }));
    }
    case 'attackBatch':
      // CR 508.1b, 508.6, 603.2c (Demonic Covenant): "attack a player": one occurrence for each player attacked as a player, with the creatures that attack that player.
      // "attack an opponent" (Firkraag): the same, and "that player" is the player attacked.
      if (
        event.kind === 'attackersDeclared' &&
        (trigger.eachAttackedPlayer === true || trigger.eachAttackedOpponent === true)
      ) {
        const players = [
          ...new Set(
            event.attackers.flatMap((a) => (a.target.kind === 'player' ? [a.target.seat] : [])),
          ),
        ];
        return players.map((player) => ({
          subject: null,
          seat: event.seat,
          player: trigger.eachAttackedOpponent === true ? player : event.seat,
          attackers: event.attackers
            .filter((a) => a.target.kind === 'player' && a.target.seat === player)
            .map((a) => a.object),
          attacked: [player],
          attackedAt: [player],
        }));
      }
      // CR 508.1, 603.2 (D-149): once for the whole declaration, whoever the creatures attack.
      return event.kind === 'attackersDeclared'
        ? [
            {
              subject: null,
              seat: event.seat,
              player: event.seat,
              attackers: event.attackers.map((a) => a.object),
              attackersAtPlayer: event.attackers.map((a) =>
                a.target.kind === 'player' ? a.target.seat : null,
              ),
              attackersAt: event.attackers.map((a) => {
                if (a.target.kind === 'player') return a.target.seat;
                const attacked = state.objects[a.target.object];
                return attacked !== undefined &&
                  derive(state, attacked).types.includes('planeswalker')
                  ? controllerOf(state, attacked)
                  : null;
              }),
              attacked: event.attackers.flatMap((a) =>
                a.target.kind === 'player' ? [a.target.seat] : [],
              ),
              // CR 508.1b (D-643): a planeswalker attacked counts for its controller as the declaration is made; a battle is neither a player nor a planeswalker.
              attackedAt: event.attackers.flatMap((a) => {
                if (a.target.kind === 'player') return [a.target.seat];
                const attacked = state.objects[a.target.object];
                return attacked !== undefined &&
                  derive(state, attacked).types.includes('planeswalker')
                  ? [controllerOf(state, attacked)]
                  : [];
              }),
            },
          ]
        : [];
    case 'countersSpell': {
      // CR 701.6a: the spell countered has left the stack by now; what it was is its last-known information.
      if (event.kind !== 'countered') return [];
      const countered = objectOrLki(state, event.object);
      return countered?.stack?.kind === 'spell'
        ? [{ subject: event.object, seat: event.by, player: event.by }]
        : [];
    }
    case 'ringTempted':
      // CR 701.54d (D-196): each time the Ring tempts a player, whatever they could choose.
      // Galadriel group 1: the creature chosen is the subject, for "if you chose a creature other than ~ as your Ring-bearer" (`ringBearerChosen`); no other ability reads it.
      return event.kind === 'ringTempted' &&
        (trigger.bearerChosen !== true || event.bearer !== null)
        ? [
            {
              subject: event.bearer,
              seat: event.seat,
              player: event.seat,
            },
          ]
        : [];
    case 'expend':
      // CR 700.14: the payment of a spell's cost took the mana its caster spent on spells this turn from less than N to at least N. The total only grows, so this happens at most once a
      // turn; a cast that spent no mana has no `expend`.
      return event.kind === 'spellCast' &&
        event.expend !== undefined &&
        event.expend.before < trigger.amount &&
        event.expend.after >= trigger.amount
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'dungeonCompleted':
      // CR 309.7, 701.49c: once each time a player's dungeon is completed.
      return event.kind === 'dungeonCompleted'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    case 'chapter':
      // CR 714.2b, 714.2c: once for each chapter number the lore counters newly reached.
      if (event.kind !== 'counterAdded' || lore === null) return [];
      return chaptersReached(lore, trigger.from, trigger.to)
        .filter((chapter) => trigger.only === undefined || trigger.only.includes(chapter))
        .map((chapter) => ({ subject: event.object, seat: null, chapter }));
    case 'classLevel':
      return event.kind === 'classLevelReached' && event.level === trigger.level
        ? [{ subject: event.object, seat: null }]
        : [];
    case 'removesCounterWhileExiled':
      // CR 113.6b (Watcher of Hours): the ability of a card in exile, found by `findLaterTriggers`; a permanent on the battlefield has none of this event.
      return [];
    case 'votingFinished':
      // CR 701.38a (Erestor of the Council): every player has voted in a vote of any spell or ability; the record of the votes goes to the ability.
      return event.kind === 'votesRevealed' && event.choice !== true
        ? [{ subject: null, seat: null, votes: event.cast }]
        : [];
    case 'cleanupStep':
      // CR 514.3a, 603.2b (Necromancy): at the beginning of a cleanup step, whoever's turn it is.
      return event.kind === 'stepBegan' && event.step === 'cleanup'
        ? [{ subject: null, seat: event.seat, player: event.seat }]
        : [];
    default: {
      const unreachable: never = trigger;
      return unreachable;
    }
  }
}

/** An object that may have triggered abilities: where they are and who controls them. */
interface Candidate {
  readonly id: ObjectId;
  readonly controller: SeatId;
  /** What it is attached to, as it was when the event happened (D-111, `attached` subjects). */
  readonly attachedTo: ObjectId | null;
  /** The player an Aura that enchants a player is attached to (D-629). */
  readonly attachedToPlayer?: SeatId;
  /** Triggered abilities with their index among the object's abilities. */
  readonly triggered: readonly { readonly index: number; readonly ability: TriggeredAbility }[];
}

/** CR 603.6c, 603.10a: "When ~ is put into a graveyard from anywhere" is found on the card in the graveyard it became, wherever it works from. */
function isSelfGraveyardEntry(trigger: Trigger): boolean {
  return trigger.kind === 'putIntoGraveyard' && trigger.self === true;
}

function triggeredOf(
  abilities: readonly Ability[],
  where?: 'graveyard' | 'exile' | 'command',
): Candidate['triggered'] {
  const inGraveyard = where === 'graveyard';
  // CR 113.6b (D-151): an ability that works from the graveyard works only there; the others work where the object is checked from.
  // CR 702.29c (D-179): "when you cycle this card" works from whatever zone the card winds up in, so it is found wherever the card is.
  return abilities.flatMap((ability, index) =>
    ability.kind === 'triggered' &&
    // CR 113.6b (Eminence): from the command zone only an ability that says it works there.
    (where !== 'command' ||
      ability.alsoFunctionsInCommandZone === true ||
      ability.functionsIn === 'command') &&
    // CR 113.6b: an ability that works from the command zone alone works nowhere else.
    (ability.functionsIn !== 'command' || where === 'command') &&
    // CR 113.6b, 702.62b (Nihilith): an ability that works from exile works only there.
    (((ability.functionsIn === 'graveyard') === inGraveyard &&
      (ability.functionsIn === 'exile') === (where === 'exile')) ||
      ability.trigger.kind === 'cycled' ||
      isSelfGraveyardEntry(ability.trigger))
      ? [{ index, ability }]
      : [],
  );
}

/**
 * The objects outside the battlefield that have a triggered ability working there: the cards in the graveyards (CR 113.6b, D-151), by their
 * definitions, and the emblems of the command zones (CR 114.4, D-201).
 */
function graveyardTriggerCards(state: GameState): ObjectId[] {
  const out: ObjectId[] = [];
  for (const seat of state.seats) {
    for (const id of seat.graveyard) {
      const card = state.objects[id]?.card;
      const definition = card === null || card === undefined ? undefined : state.cards[card];
      const face =
        definition === undefined ? undefined : state.definitions[definition.definition]?.faces[0];
      if (
        face?.abilities.some(
          (a) =>
            (a.kind === 'triggered' && a.functionsIn === 'graveyard') ||
            // CR 702.59a: recover is a triggered ability of the card in the graveyard, written by `derive` from the keyword.
            (a.kind === 'keyword' && a.keyword.kind === 'recover'),
        )
      ) {
        out.push(id);
      }
    }
  }
  // CR 113.6b, 702.62b (Nihilith): the cards in exile with a triggered ability that works there.
  for (const id of state.exile) {
    const card = state.objects[id]?.card;
    const definition = card === null || card === undefined ? undefined : state.cards[card];
    const face =
      definition === undefined ? undefined : state.definitions[definition.definition]?.faces[0];
    if (face?.abilities.some((a) => a.kind === 'triggered' && a.functionsIn === 'exile')) {
      out.push(id);
    } else if (
      // CR 113.6b, 613.1f (Cosima): a triggered ability that works from exile and was given to the card for good by an effect (a layer 6 effect, found in `derive`).
      state.continuousEffects.some(
        (e) =>
          e.change.kind === 'grantAbility' &&
          e.change.ability.kind === 'triggered' &&
          e.change.ability.functionsIn === 'exile' &&
          e.objects.includes(id),
      )
    ) {
      out.push(id);
    }
  }
  // CR 113.6b (Eminence, Oloro): the cards of the command zones with a triggered ability that works there.
  for (const seat of state.seats) {
    for (const id of seat.command) {
      const card = state.objects[id]?.card;
      const definition = card === null || card === undefined ? undefined : state.cards[card];
      const face =
        definition === undefined ? undefined : state.definitions[definition.definition]?.faces[0];
      if (
        face?.abilities.some(
          (a) =>
            a.kind === 'triggered' && (a.alsoFunctionsInCommandZone || a.functionsIn === 'command'),
        )
      ) {
        out.push(id);
      }
    }
  }
  // CR 114.4 (D-201): the triggered abilities of an emblem work from the command zone.
  out.push(...emblemsOf(state));
  return out;
}

function candidateFor(state: GameState, id: ObjectId): Candidate | null {
  const live = state.objects[id];
  if (live) {
    return {
      id,
      controller: controllerOf(state, live),
      attachedTo: live.attachedTo,
      ...(live.attachedToPlayer === undefined ? {} : { attachedToPlayer: live.attachedToPlayer }),
      triggered: triggeredOf(
        derive(state, live).abilities,
        live.zone === 'graveyard'
          ? 'graveyard'
          : live.zone === 'exile'
            ? 'exile'
            : live.zone === 'command' && live.emblem !== true
              ? 'command'
              : undefined,
      ),
    };
  }
  // CR 113.7a, 603.10a: an object that has left is checked as it last existed.
  const lki = state.lki[id];
  if (!lki) return null;
  return {
    id,
    controller: lki.object.controller, // stored controller
    attachedTo: lki.object.attachedTo,
    ...(lki.object.attachedToPlayer === undefined
      ? {}
      : { attachedToPlayer: lki.object.attachedToPlayer }),
    triggered: triggeredOf(lki.abilities),
  };
}

function matchesWhat(
  state: GameState,
  what: TriggerSubject,
  subject: GameObject | null,
  candidate: Candidate,
): boolean {
  if (subject === null) return false;
  if ('kind' in what) {
    // D-111: "equipped creature": the permanent this one is attached to, which is still the id the host
    // had when it left (the attachment is only undone by a later state-based action, CR 704.5n).
    return what.kind === 'attached'
      ? candidate.attachedTo === subject.id
      : subject.id === candidate.id;
  }
  return matchesFilter(state, subject, what, {
    controller: candidate.controller,
    source: candidate.id,
    // CR 701.40b (Kaust): "a creature you control that was turned face up this turn" reads the turn log.
    ...(what.turnedFaceUpThisTurn === true ? { turnedUp: state.turnLog.turnedUp ?? [] } : {}),
    ...(what.attackedThisTurn === true || what.notAttackedThisTurn === true
      ? { attackedObjects: state.turnLog.attackedWith.map((a) => a.object) }
      : {}),
  });
}

/**
 * CR 508.1b (D-133): whether the creature was declared as attacking what the trigger names: the controller of the
 * ability as a player, or also a planeswalker that player controls.
 */
function attacksAt(
  state: GameState,
  at:
    | 'you'
    | 'youOrPlaneswalkers'
    | 'defendingYou'
    | 'opponent'
    | 'opponentOrPlaneswalkers'
    | 'player'
    | 'enchantedPlayer'
    | undefined,
  target: AttackTarget | undefined,
  you: SeatId,
  enchanted: SeatId | undefined,
): boolean {
  if (at === undefined) return true;
  if (target === undefined) return false;
  // CR 303.4m, 508.1b (Curse of Predation): "attacks enchanted player": the player the Aura enchants, as a player; an Aura attached to no player never triggers.
  if (at === 'enchantedPlayer') {
    return enchanted !== undefined && target.kind === 'player' && target.seat === enchanted;
  }
  // CR 508.1b, 508.6: "attacks one of your opponents": a player other than the controller, as a player.
  if (at === 'opponent') return target.kind === 'player' && target.seat !== you;
  // CR 508.1b, 508.6 (Gahiji, Honored One): "attacks one of your opponents or a planeswalker an opponent controls": an opponent of the controller as a player, or a
  // planeswalker an opponent controls (not a battle).
  if (at === 'opponentOrPlaneswalkers') {
    if (target.kind === 'player') return target.seat !== you;
    const walker = objectOrLki(state, target.object);
    return (
      walker !== null &&
      controllerOf(state, walker) !== you &&
      derive(state, walker).types.includes('planeswalker')
    );
  }
  // CR 508.1b (Shredder, Shadow Master): "attacks a player": declared as attacking a player, not a planeswalker or a battle.
  if (at === 'player') return target.kind === 'player';
  if (target.kind === 'player') return target.seat === you;
  if (at === 'you') return false;
  // CR 508.5: the defending player of a creature attacking a planeswalker or a battle is the controller or the protector.
  if (at === 'defendingYou') return defenderOf(state, target) === you;
  const permanent = objectOrLki(state, target.object);
  return (
    permanent !== null &&
    controllerOf(state, permanent) === you &&
    derive(state, permanent).types.includes('planeswalker')
  );
}

/** Wedding Ring: "during their turn" and "an opponent who controls an artifact named ~", of the player of a `drawn` or `lifeGained` event. */
function actorQualifies(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'drawn' | 'lifeGained' }>,
  seat: SeatId | null,
  candidate: Candidate,
): boolean {
  if (trigger.duringTheirTurn !== true && trigger.actorControls === undefined) return true;
  if (seat === null || (trigger.duringTheirTurn === true && state.turn.activeSeat !== seat)) {
    return false;
  }
  const filter = trigger.actorControls;
  return (
    filter === undefined ||
    countMatching(
      state,
      { ...filter, controller: 'you' },
      { controller: seat, source: candidate.id },
    ) > 0
  );
}

function matches(
  state: GameState,
  trigger: Trigger,
  occ: Occurrence,
  candidate: Candidate,
): boolean {
  const subject = occ.subject === null ? null : objectOrLki(state, occ.subject);
  const ctx = { controller: candidate.controller, source: candidate.id };
  switch (trigger.kind) {
    case 'attacks':
      if (!matchesWhat(state, trigger.what, subject, candidate)) return false;
      // D-151: "attacks for the first time each turn": this declaration is the only one of the creature in the turn log.
      if (
        trigger.firstTimeEachTurn === true &&
        state.turnLog.attacked.filter((a) => a === occ.subject).length !== 1
      ) {
        return false;
      }
      return attacksAt(
        state,
        trigger.at,
        occ.attackTarget,
        candidate.controller,
        candidate.attachedToPlayer,
      );
    case 'entersBattlefield':
      // D-135: "enters untapped" / "enters tapped": how it entered, as it is the moment the event is noticed (the state its
      // enters replacements, CR 614.1c, left it in).
      if (trigger.tapped !== undefined && subject?.tapped !== trigger.tapped) return false;
      // CR 400.7, 404.1 (Flayer of the Hatebound): "from your graveyard": a graveyard is its owner's, so the permanent is owned by the controller of this ability.
      if (trigger.graveyardOwner === 'you' && subject?.owner !== candidate.controller) return false;
      // CR 603.6a, 400.3 (The Lost and the Damned): "enters from anywhere other than your hand": a hand is its owner's, so only a permanent from the controller's own hand is left out.
      if (
        trigger.notFromYourHand === true &&
        occ.fromZone === 'hand' &&
        subject?.owner === candidate.controller
      ) {
        return false;
      }
      // CR 603.6a, 400.3 (Thousand-Faced Shadow): "enters from your hand": a hand is its owner's, so the permanent came from the hand and is owned by the controller of this ability.
      if (
        trigger.fromYourHand === true &&
        (occ.fromZone !== 'hand' || subject?.owner !== candidate.controller)
      ) {
        return false;
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'diesBatch':
    case 'entersBatch':
      return subject !== null && matchesFilter(state, subject, trigger.what, ctx);
    case 'leavesBatch':
      // CR 603.2 (Oni-Cult Anvil): "during your turn": the active player is the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller) {
        return false;
      }
      // CR 700.4: "without dying": it went to a zone other than a graveyard.
      if (trigger.withoutDying === true && occ.toZone === 'graveyard') return false;
      return subject !== null && matchesFilter(state, subject, trigger.what, ctx);
    case 'leftGraveyard': {
      if (occ.seat !== candidate.controller) return false;
      // CR 603.2 (issue 102, Kishla Skimmer): "during your turn": the active player is the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller) {
        return false;
      }
      if (trigger.filter === undefined) return true;
      // CR 400.7: the card as it was in the graveyard (its last-known information).
      const card = occ.card === undefined ? null : objectOrLki(state, occ.card);
      return (
        card !== null && matchesFilter(state, card, { ...trigger.filter, zone: card.zone }, ctx)
      );
    }
    case 'exiledFromLibraryOrGraveyard':
    case 'commanderToCommandZone':
      return occ.seat === candidate.controller;
    case 'exiledBatch':
      return trigger.otherCards === true || occ.seat === candidate.controller;
    case 'phasedOutBatch':
      return occ.card !== candidate.id;
    case 'gainsControlOfThis':
      // CR 603.2 (Risky Move): the permanent with the ability, now under the control of the controller of the ability.
      return subject?.id === candidate.id && occ.seat === candidate.controller;
    case 'losesControlOfThis':
      // CR 603.2 (Khârn the Betrayer): the permanent with the ability, which the player it passed from controlled; the ability's controller is that player (`triggerController`).
      return subject?.id === candidate.id && occ.seat !== null && occ.seat !== candidate.controller;
    case 'exploits':
      // CR 702.110b: "When this creature exploits a creature": only the creature with the ability, which the controller of the ability controls.
      return subject?.id === candidate.id;
    case 'creatureExploits':
      // CR 702.110b: "Whenever a creature you control exploits a creature": the controller of the exploit ability (the seat of the event) is the controller of this ability.
      return occ.seat === candidate.controller;
    case 'doorUnlocked':
      // CR 709.5h: "you unlock this door": the player is the controller of the ability and the Room is its source; whether the half is the ability's own is checked by the caller.
      return occ.seat === candidate.controller && subject?.id === candidate.id;
    case 'roomFullyUnlocked':
      // CR 709.5i: "you fully unlock a Room": the player is the controller of the ability, whichever Room it is.
      return occ.seat === candidate.controller;
    case 'putIntoGraveyard':
      // CR 603.6c: "When ~ is put into a graveyard from anywhere": only the card with the ability itself.
      if (trigger.self === true) return subject !== null && subject.id === candidate.id;
      // CR 603.2: the card as it is in the graveyard (or as it last was); the filter names card types only.
      return (
        (trigger.who === 'any' ||
          (trigger.who === 'opponent'
            ? occ.seat !== null && occ.seat !== candidate.controller
            : occ.seat === candidate.controller)) &&
        (trigger.filter === undefined ||
          (subject !== null &&
            matchesFilter(state, subject, { ...trigger.filter, zone: subject.zone }, ctx)))
      );
    case 'revealsDrawn':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // The card is read where it is, in the hand it was drawn into (it can have left it by now: then its last known information, `subject` is null and a filter fails closed).
      return (
        trigger.filter === undefined ||
        (subject !== null &&
          matchesFilter(state, subject, { ...trigger.filter, zone: subject.zone }, ctx))
      );
    case 'discarded':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // D-374: "another card" is any card but the one with this ability (the Oracle word excludes the object itself).
      if (trigger.another === true && subject !== null && subject.id === candidate.id) return false;
      // D-383 (CR 701.9a): "a creature card": the card as it is where it went (its graveyard, or exile for madness), or as it last was; `occ.card` is a shown card in a library.
      const discardedCard =
        occ.unknown === true
          ? null
          : occ.card === undefined
            ? subject
            : (state.objects[occ.card] ?? subject);
      return (
        trigger.filter === undefined ||
        (discardedCard !== null &&
          matchesFilter(
            state,
            discardedCard,
            { ...trigger.filter, zone: discardedCard.zone },
            ctx,
          ))
      );
    case 'cyclesCard':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // "Another card" leaves out the card with this ability (the Oracle word excludes the object itself).
      return !(trigger.another === true && subject !== null && subject.id === candidate.id);
    case 'dies':
      if (trigger.graveyardOwner === 'you' && subject?.owner !== candidate.controller) return false;
      // CR 404.1, 700.4: a graveyard is its owner's, so "into an opponent's graveyard" is a permanent owned by another player.
      if (trigger.graveyardOwner === 'opponent' && subject?.owner === candidate.controller) {
        return false;
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'destroyedByEffect':
      // CR 102.3: every player but the controller of this ability is an opponent.
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.by === 'opponent' && occ.seat === candidate.controller) return false;
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'becomesAttached': {
      // CR 701.3, 303.4f (Siona): both permanents are read as they are now, on the battlefield, relative to the controller of this ability.
      const host = occ.host === undefined ? undefined : state.objects[occ.host];
      return (
        subject !== null &&
        subject.zone === 'battlefield' &&
        host !== undefined &&
        host.zone === 'battlefield' &&
        subject.attachedTo === host.id &&
        matchesFilter(state, subject, { ...trigger.what, zone: 'battlefield' }, ctx) &&
        matchesFilter(state, host, { ...trigger.to, zone: 'battlefield' }, ctx)
      );
    }
    case 'becomesUnattached':
      // CR 701.3d: only the attachment that came loose has this ability to trigger.
      return occ.attachment === candidate.id;
    case 'becomesTapped':
      // CR 603.2, 500.1 (Captain America, Living Legend): "during your turn": the active player is the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller) {
        return false;
      }
      // CR 603.2, 701.26a (Captain America): "the first time that creature has become tapped this turn": the turn log (recorded after the triggers of an event are found) has no earlier
      // tap of this same object.
      if (
        trigger.firstTimeEachTurn === true &&
        (occ.subject === null || (state.turnLog.tapped ?? []).includes(occ.subject))
      ) {
        return false;
      }
      // CR 701.26a, 508.1f (D-510): who tapped it, relative to the controller of this ability, and "if it isn't being declared as an attacker".
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.by === 'opponent' && (occ.seat === null || occ.seat === candidate.controller)) {
        return false;
      }
      if (trigger.notAsAttacker === true && occ.attacker === true) return false;
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'milled':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 701.17a: at least one card milled is of the kind the filter names, as it is in the graveyard (or as it last was).
      return (
        trigger.filter === undefined ||
        (occ.cards ?? []).some((id) => {
          const card = objectOrLki(state, id);
          return (
            card !== null && matchesFilter(state, card, { ...trigger.filter, zone: card.zone }, ctx)
          );
        })
      );
    case 'proliferates':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      return true;
    case 'givesGift':
      // CR 702.174c: the player who gave the gift, relative to the controller of this ability.
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      return trigger.who !== 'opponent' || occ.seat !== candidate.controller;
    case 'scries':
    case 'surveils':
    case 'searchesLibrary':
    case 'rollsHighest':
    case 'rollsAtLeast':
    case 'rollsDice':
    case 'winsCoinFlip':
    case 'winsClash':
    case 'becomesMonarch':
    case 'losesGame':
      // CR 104.3 (Share the Spoils): the player who lost the game, relative to the controller of this ability.
      // CR 701.22, 701.25 (D-513): the player who scried or surveilled, relative to the controller of this ability. CR 706.1a: the player who rolled the die.
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 303.4m, 603.2 (Curse of Vengeance): "enchanted player loses the game": the player this Aura is attached to; attached to no player, no trigger.
      if (
        trigger.who === 'enchantedPlayer' &&
        (candidate.attachedToPlayer === undefined || occ.seat !== candidate.attachedToPlayer)
      ) {
        return false;
      }
      // CR 603.2 (Whispering Snitch): "for the first time each turn" is the first surveil of that player in the turn.
      return (
        trigger.kind !== 'surveils' || trigger.firstEachTurn !== true || occ.firstSurveil === true
      );
    case 'dealtDamage': {
      // CR 120.3, 113.7a (Archfiend of Spite): "a source an opponent controls": the controller of the source (the occurrence's player) is not the controller of this ability.
      if (
        trigger.sourceController === 'opponent' &&
        (occ.player === undefined || occ.player === candidate.controller)
      ) {
        return false;
      }
      // CR 113.7a (Vraska the Unseen): "a creature deals combat damage to ~": the source of the damage, as it is or as it last was, matches the filter.
      if (trigger.by !== undefined) {
        const damager =
          occ.damageSource === undefined ? null : objectOrLki(state, occ.damageSource);
        if (damager === null || !matchesFilter(state, damager, trigger.by, ctx)) return false;
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    }
    case 'becomesUntapped':
      // CR 502.3 (The Ninth Doctor): "during your untap step".
      if (
        trigger.untapStep === true &&
        !(state.turn.step === 'untap' && state.turn.activeSeat === candidate.controller)
      ) {
        return false;
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'becomesMonstrous':
    case 'becomesRenowned':
    case 'becomesCrewed':
    case 'transforms':
    case 'mutates':
    case 'finalChapterResolves':
    case 'connives': // CR 701.50f
    case 'evolves': // CR 702.100b
    case 'becomesBlocked':
    case 'becomesUnblocked':
    case 'fights':
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'explores':
      // CR 701.44a: "explores a land card" / "explores a nonland card": the card revealed as the permanent explored.
      if (trigger.revealed !== undefined && occ.revealed !== trigger.revealed) return false;
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'turnedFaceUp':
      // CR 116.2b: "Whenever you turn a permanent face up": the player who took the special action is the controller of this ability.
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'blocks': {
      // CR 509.3b: "blocks a creature with flying": the attacker blocked, as it is when it is declared a blocked creature, matches the filter.
      if (trigger.blockedFilter !== undefined) {
        const blocked = occ.blocked === undefined ? null : objectOrLki(state, occ.blocked);
        if (blocked === null || !matchesFilter(state, blocked, trigger.blockedFilter, ctx)) {
          return false;
        }
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    }
    case 'becomesBlockedBy': {
      // CR 702.25a: "a creature without flanking": the blocker as it is when it is declared.
      const blocker = occ.blocker === undefined ? null : objectOrLki(state, occ.blocker);
      return (
        blocker !== null &&
        matchesWhat(state, trigger.what, subject, candidate) &&
        matchesFilter(state, blocker, trigger.by, ctx)
      );
    }
    case 'state':
    case 'tappedForMana':
    case 'combatDamageBatch':
    case 'damageBatch':
      return false;
    case 'sourceDealsDamage':
      return (
        trigger.batch !== true &&
        occ.damageSource !== undefined &&
        damageSourceMatches(state, trigger, occ.damageSource, candidate)
      );
    case 'entersCausesTrigger': {
      // CR 603.2, 603.6a, 113.7a (Aboleth Spawn): the permanent that entered, as it is or as it last was, matches the filter ("a creature") and is controlled by the player `who` names.
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      const entered = occ.entered === undefined ? null : objectOrLki(state, occ.entered);
      return (
        entered !== null &&
        matchesFilter(state, entered, { ...trigger.what, zone: entered.zone }, ctx)
      );
    }
    case 'crimeCommitted':
    case 'tokenCreated':
    case 'activatesAbility':
      // CR 107.3, 602.2b, 603.4: "if that ability's activation cost contains {X}": an {X} symbol in the mana of its cost ("Pay X life" and "-X" are not an {X}).
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.xCost === true &&
        !(
          subject?.stack?.ability?.kind === 'activated' &&
          subject.stack.ability.cost.some((c) => c.kind === 'mana' && c.symbols.includes('X'))
        )
      ) {
        return false;
      }
      // CR 115.9c (Bill Potts): the ability has targets, and each one is this permanent.
      if (trigger.kind === 'activatesAbility' && trigger.targetsOnlyThis === true) {
        const targets = subject?.stack?.chosenTargets ?? [];
        if (
          targets.length === 0 ||
          !targets.every((t) => t.kind === 'object' && t.id === candidate.id)
        ) {
          return false;
        }
      }
      // CR 602.2b, 118.3, 701.21a, 603.4 (Ashnod the Uncaring): "if one or more permanents were sacrificed to activate it": a sacrifice paid as a cost of the ability itself (a permanent
      // sacrificed for the mana of a mana ability, such as a Treasure, is a cost of that mana ability, CR 605.3a, and is not recorded here).
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.sacrificedAsCost === true &&
        (subject?.stack?.sacrificedAsCost?.length ?? 0) === 0
      ) {
        return false;
      }
      // CR 602.2b, 118.3, 119.4, 603.4 (Verrak, Warped Sengir): "if life was paid to activate it": a payment of life that is a cost of the ability itself.
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.lifePaidAsCost === true &&
        (subject?.stack?.lifePaidAsCost ?? 0) <= 0
      ) {
        return false;
      }
      // CR 606.4, 606.5, 603.4 (Way of the Mind Sculptor): "if you removed two or more loyalty counters to activate it": the counters the total loyalty cost removed.
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.loyaltyRemovedAsCost !== undefined &&
        (subject?.stack?.loyaltyRemovedAsCost ?? 0) < trigger.loyaltyRemovedAsCost
      ) {
        return false;
      }
      // CR 702.49a, 702.49d (Satoru Umezawa): "a ninjutsu ability": one a Ninjutsu or Commander ninjutsu keyword expanded to.
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.ninjutsu === true &&
        !(subject?.stack?.ability?.kind === 'activated' && subject.stack.ability.ninjutsu === true)
      ) {
        return false;
      }
      // CR 606.2, 602.2 (Jaya's Phoenix): "the next loyalty ability you activate": an activated ability with a loyalty symbol in its cost.
      if (
        trigger.kind === 'activatesAbility' &&
        trigger.loyalty === true &&
        !(
          subject?.stack?.ability?.kind === 'activated' &&
          isLoyaltyAbility(subject.stack.ability.cost)
        )
      ) {
        return false;
      }
      // CR 700.13, 111.2, 602.2 (D-464, D-465): the player who committed the crime or created the token, relative to the controller of this ability.
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 602.2, 301.5a (Battlemage's Bracers): "an ability of equipped creature": the source of the ability activated is the permanent this one is attached to.
      if (trigger.kind === 'activatesAbility' && trigger.ofAttached === true) {
        const sourceId = subject?.stack?.source ?? null;
        if (sourceId === null || candidate.attachedTo !== sourceId) return false;
      }
      // CR 602.2, 113.7a: "an ability of an artifact they control": the source of the ability activated, as it was as the ability was activated.
      if (trigger.kind === 'activatesAbility' && trigger.ofSource !== undefined) {
        const sourceId = subject?.stack?.source ?? null;
        const source = sourceId === null ? null : objectOrLki(state, sourceId);
        if (
          source === null ||
          !matchesFilter(
            state,
            source,
            { ...trigger.ofSource, zone: source.zone },
            { ...ctx, ...(occ.player === undefined ? {} : { triggerPlayer: occ.player }) },
          )
        ) {
          return false;
        }
      }
      return true;
    case 'lifeGained':
    case 'investigated':
      if (trigger.kind === 'lifeGained' && !actorQualifies(state, trigger, occ.seat, candidate)) {
        return false;
      }
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      return trigger.firstEachTurn !== true || occ.gainNth === 1;
    case 'countersPut':
      return occ.seat === candidate.controller; // "you put": the only reading there is
    case 'energyGained':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 603.2: "during your turn" is the turn of the controller of this ability.
      return trigger.duringTurn !== 'you' || state.turn.activeSeat === candidate.controller;
    case 'lifeLost':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 603.2: "during each of their turns" is a loss in a turn of the player who lost the life.
      if (trigger.duringTheirTurn === true && state.turn.activeSeat !== occ.seat) return false;
      // CR 603.2 (Kefka, Ruler of Ruin): "during your turn" is the turn of the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller)
        return false;
      return trigger.firstEachTurn !== true || occ.firstLoss === true;
    case 'countersAdded':
      if (trigger.counter !== undefined && occ.counter !== trigger.counter) return false;
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      // CR 122.6 (Bold Plagiarist): "an opponent puts": a player other than the controller of the ability put them.
      if (trigger.by === 'opponent' && (occ.seat === null || occ.seat === candidate.controller)) {
        return false;
      }
      // CR 109.4 (Bold Plagiarist): "on a creature they control": the permanent is controlled by the player who put the counters.
      if (
        trigger.byControls === true &&
        (subject === null || occ.seat === null || controllerOf(state, subject) !== occ.seat)
      ) {
        return false;
      }
      // CR 122.6 (Midnight Clock): "When the twelfth hour counter is put on this artifact": the putting that takes the number from below `reaches` to `reaches` or more.
      if (trigger.reaches !== undefined) {
        const now = subject?.counters[trigger.counter ?? ''] ?? 0;
        if (now < trigger.reaches || now - (occ.countersPut ?? 0) >= trigger.reaches) return false;
      }
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'lastCounterRemoved':
      // CR 702.63a: the permanent has none of that kind of counter now, and is the one the ability belongs to.
      return (
        (subject?.counters[trigger.counter] ?? 0) === 0 &&
        matchesWhat(state, trigger.what, subject, candidate)
      );
    case 'countersRemoved':
      // CR 122.1: the permanent the ability belongs to is the one the counters came off.
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'playerAttacksOpponent': {
      // "One of your opponents": a player other than the controller of the ability (D-648). "One or more of your opponents" (Jolene, CR 508.1b): any of the players attacked is one.
      if (trigger.oneOrMore === true) {
        return (occ.attacked ?? []).some((p) => p !== candidate.controller);
      }
      const attacked = occ.attacked?.[0];
      return attacked !== undefined && attacked !== candidate.controller;
    }
    case 'unblockedAttackBatch':
      // CR 509.1h: the unblocked creatures are an opponent's and attack the controller of this ability.
      return occ.seat !== candidate.controller && occ.attacked?.[0] === candidate.controller;
    case 'attackBatch': {
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 508.6 (Firkraag): "attack an opponent": the player attacked is an opponent of the controller of this ability.
      if (trigger.eachAttackedOpponent === true && occ.attacked?.[0] === candidate.controller) {
        return false;
      }
      // D-629 (CR 303.4m, 508.1b): "Whenever enchanted player is attacked": the Aura's player was declared as attacked, as a player and not through a planeswalker.
      if (
        trigger.attackedEnchantedPlayer === true &&
        (candidate.attachedToPlayer === undefined ||
          !(occ.attacked ?? []).includes(candidate.attachedToPlayer))
      ) {
        return false;
      }
      // CR 303.4m, 508.1b, 508.6 (Tenuous Truce): "you attack enchanted opponent or a planeswalker they control": a creature was declared as attacking the Aura's player or a
      // planeswalker that player controls (`attackersAt`).
      if (
        trigger.attackedEnchantedPlayerOrPlaneswalkers === true &&
        (candidate.attachedToPlayer === undefined ||
          !(occ.attackersAt ?? []).includes(candidate.attachedToPlayer))
      ) {
        return false;
      }
      // CR 303.4m, 508.1 (Tenuous Truce): "when they attack": the player the Aura enchants declared the attackers.
      if (
        trigger.byEnchantedPlayer === true &&
        (candidate.attachedToPlayer === undefined || occ.seat !== candidate.attachedToPlayer)
      ) {
        return false;
      }
      // CR 508.1b: "Whenever an opponent attacks you": the controller of the ability was declared as attacked, as a player.
      if (trigger.attackedYou === true && !(occ.attacked ?? []).includes(candidate.controller)) {
        return false;
      }
      // CR 508.1b, 508.6 (Cunning Rhetoric): "attacks you and/or one or more planeswalkers you control": a creature was declared as attacking the controller of the ability or a
      // planeswalker they control (`attackersAt`: the player, or the controller of the planeswalker; null for a battle).
      if (
        trigger.attackedYouOrPlaneswalkers === true &&
        !(occ.attackersAt ?? []).includes(candidate.controller)
      ) {
        return false;
      }
      // CR 508.1b, 508.6 (Mila, Crafty Companion; unchecked): "attacks one or more planeswalkers you control": a creature was declared as attacking a planeswalker the controller of the
      // ability controls (`attackersAt` names the controller, `attackersAtPlayer` is null: it was not an attack on them as a player).
      if (
        trigger.attackedPlaneswalkers === true &&
        !(occ.attackersAt ?? []).some(
          (at, i) => at === candidate.controller && occ.attackersAtPlayer?.[i] === null,
        )
      ) {
        return false;
      }
      // CR 726.1, 508.1b (Loot Dispute): "you attack the player who has the initiative": that player was declared as attacked, as a player.
      if (
        trigger.attackedInitiativeHolder === true &&
        (state.initiative === undefined || !(occ.attacked ?? []).includes(state.initiative))
      ) {
        return false;
      }
      // CR 508.1b, 508.6 (Karazikar): "an opponent attacks another one of your opponents": a creature was declared as attacking, as a player, an opponent of the controller who is not
      // the attacking player (the creatures counted are those, in `attackBatchMembers`).
      if (
        trigger.attackedOtherOpponent === true &&
        !(occ.attacked ?? []).some((p) => p !== occ.seat && p !== candidate.controller)
      ) {
        return false;
      }
      // CR 508.1, 603.2c (Frontline Medic): "Whenever ~ and at least two other creatures attack": the permanent itself is one of the creatures counted.
      const members = attackBatchMembers(
        state,
        trigger,
        occ,
        candidate.controller,
        candidate.id,
        ctx,
      );
      // CR 508.1, 603.2c (Love on the Battlefield): "attack with exactly two creatures": no more than the number, as they are declared.
      if (
        trigger.exactly === true
          ? members.length !== trigger.atLeast
          : members.length < trigger.atLeast
      ) {
        return false;
      }
      // CR 508.1, 208.1 (Ugin's Mastery): "creatures with total power 6 or greater": the power of the creatures declared, each as it is as they are declared (CR 107.1b: not below 0).
      return (
        trigger.totalPowerAtLeast === undefined ||
        members.reduce(
          (sum, id) => sum + Math.max(0, statOf(state, id, 'power') ?? state.lki[id]?.power ?? 0),
          0,
        ) >= trigger.totalPowerAtLeast
      );
    }
    case 'chapter':
      // CR 714.2b: "when lore counters are put onto this Saga": the Saga the ability sits on.
      return subject !== null && subject.id === candidate.id;
    case 'classLevel':
      // CR 716.2: a Class's own level changed; another Class reaching the same level does not trigger this ability.
      return subject !== null && subject.id === candidate.id;
    case 'cycled':
      // CR 702.29c: "when you cycle this card": the card with the ability is the one that was cycled.
      return subject !== null && subject.id === candidate.id;
    case 'enlists':
      // CR 607.2h: the ability is linked to the enlist ability of the creature itself: only that creature's enlist triggers it.
      return subject !== null && subject.id === candidate.id;
    case 'exerted':
      // CR 607.2h: the ability is linked to the exert ability of the creature itself: only that creature's exert triggers it.
      return subject !== null && subject.id === candidate.id;
    case 'countersSpell':
      // CR 603.2: "a spell or ability you control".
      return occ.seat === candidate.controller;
    case 'ringTempted':
      // CR 701.54d: "Whenever the Ring tempts you": the player the Ring tempted controls the ability.
      return occ.seat === candidate.controller;
    case 'dungeonCompleted':
      // CR 309.7: "Whenever you complete a dungeon": the player whose dungeon was completed controls the ability.
      return occ.seat === candidate.controller;
    case 'expend':
      // CR 700.14: "Whenever you expend N": the player who paid for the spell controls the ability.
      return occ.seat === candidate.controller;
    case 'landfall':
      // "Whenever a land enters under your control": the land's controller is the ability's.
      return (
        subject !== null &&
        controllerOf(state, subject) === candidate.controller &&
        derive(state, subject).types.includes('land')
      );
    case 'playsCard':
      // CR 305.1, 601.2, 205.2a: "you play a card with two or more card types": the player is the controller of the ability, the card types are those of the card as it is played
      // (the land on the battlefield, the spell on the stack).
      return (
        subject !== null &&
        // Share the Spoils (CR 603.2): "a player" or "an opponent" plays the card; without `who` it is the controller of the ability.
        (trigger.who === undefined || trigger.who === 'you'
          ? occ.seat === candidate.controller
          : trigger.who === 'any' || occ.seat !== candidate.controller) &&
        // Share the Spoils (CR 607.2a): a card played with the permission of this very permanent.
        (trigger.fromLinkedExile !== true || occ.viaLinkedExile === candidate.id) &&
        // CR 305.1 (Burgeoning): "plays a land" is a land play, never a spell.
        (trigger.landsOnly !== true || occ.landPlay === true) &&
        // "another land": not the permanent with the ability (City of Traitors itself being played).
        (trigger.other !== true || subject.id !== candidate.id) &&
        // Urianger Augurelt (CR 305.1, 601.2a): "a land from exile or a spell from exile".
        (trigger.fromExile !== true || occ.fromZone === 'exile') &&
        // Shanid, Sleepers' Scourge (CR 205.4a): a legendary land or a legendary spell.
        (trigger.legendary !== true || derive(state, subject).supertypes.includes('legendary')) &&
        derive(state, subject).types.length >= (trigger.minCardTypes ?? 1)
      );
    case 'castSpell': {
      if (subject === null) return false;
      // CR 702.85a (D-120): "When you cast this spell" is the spell's own ability, for that spell only.
      if (trigger.self === true && subject.id !== candidate.id) return false;
      // CR 601.2a: the zone the spell was cast from.
      if (trigger.notFromExile === true && subject.stack?.castFrom === 'exile') return false;
      // CR 601.3, 603.2 (Galea, Kindler of Hope): "When you cast an Equipment spell this way": cast from the top of the library with the permission of this very permanent.
      if (trigger.viaSource === true && occ.viaLibrary !== candidate.id) return false;
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.by === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 607.2d (Sewer Nemesis): "Whenever the chosen player casts a spell": the player this permanent chose as it entered; none chosen, no trigger.
      if (trigger.by === 'chosenPlayer') {
        const chosenSeat = chosenOf(state, candidate.id)?.player;
        if (chosenSeat === undefined || occ.seat !== chosenSeat) return false;
      }
      // CR 303.4m, 603.2 (Maddening Hex): "Whenever enchanted player casts a spell": the player this Aura is attached to; attached to no player, no trigger.
      if (trigger.by === 'enchantedPlayer') {
        if (candidate.attachedToPlayer === undefined || occ.seat !== candidate.attachedToPlayer)
          return false;
      }
      // D-229: "their second spell each turn": the caster's nth spell of the turn.
      if (trigger.nth !== undefined && occ.nth !== trigger.nth) return false;
      // CR 601.2i, 603.2: "your first instant or sorcery spell each turn" (or "fourth noncreature"): no other spell of those card types was cast by the caster before it this turn (this one is in the log).
      const ofKindCount = trigger.firstOfKind === true ? 1 : trigger.nthOfKind;
      if (ofKindCount !== undefined) {
        const wanted = [
          ...(trigger.filter.types ?? []),
          ...(trigger.filter.anyOf ?? []).flatMap((m) => m.types ?? []),
        ];
        // CR 205.3, 601.2i (Lady Loki): "your first instant, sorcery, or Villain spell each turn": a member of the filter that names a subtype also makes a spell of that kind.
        const wantedSubtypes = (trigger.filter.anyOf ?? []).flatMap((m) =>
          m.types === undefined ? (m.subtypes ?? []) : [],
        );
        // Issue 81 (Plan for All Outcomes): "your first noncreature spell each turn": the card types the spell must not have (`notTypes`), with no type to name.
        const unwanted = trigger.filter.notTypes ?? [];
        // CR 700.12 (Discreet Retreat): "your first outlaw spell each turn": the spells that were outlaws as they were cast.
        const outlawOnly = trigger.filter.outlaw === true;
        // CR 601.2a, 404.1 (Sevinne, the Chronoclasm): "your first instant or sorcery spell from your graveyard each turn": only the spells cast from the caster's own graveyard count,
        // whether or not this permanent was on the battlefield then (the turn's log is the game's).
        const ownGraveyardOnly = trigger.filter.castFromOwnGraveyard === true;
        // CR 105.2, 601.2i (Zenith Chronicler): "their first multicolored spell each turn": the number of colors the spell had as it was cast.
        const colorCount = trigger.filter.colorCount;
        const same = state.turnLog.castSpells.filter(
          (s) =>
            s.seat === occ.seat &&
            (colorCount === undefined || compares(colorCount, s.colorCount ?? 0)) &&
            (!outlawOnly || s.outlaw === true) &&
            (!ownGraveyardOnly || s.fromOwnGraveyard === true) &&
            (wanted.length + wantedSubtypes.length === 0 ||
              s.types.some((t) => wanted.includes(t)) ||
              (s.subtypes ?? []).some((t) => wantedSubtypes.includes(t))) &&
            !s.types.some((t) => unwanted.includes(t)),
        );
        if (same.length !== ofKindCount) return false;
      }
      // D-565: "during each opponent's turn" is relative to the controller of this ability.
      if (trigger.duringTurn === 'opponent' && state.turn.activeSeat === candidate.controller)
        return false;
      // CR 603.2: "during your turn": the active player is the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller)
        return false;
      // CR 603.2 (The Council of Four): "during their turn": the active player is the caster.
      if (trigger.duringTheirTurn === true && state.turn.activeSeat !== occ.seat) return false;
      return matchesFilter(state, subject, trigger.filter, ctx);
    }
    case 'step':
      // Paradox Haze: "first upkeep each turn": an added upkeep step is a later one.
      if (trigger.firstEachTurn === true && state.turn.upkeepsBegun !== 1) return false;
      // CR 503 to 514: whose turn it is, relative to the controller of the ability.
      if (trigger.whose === 'you') return occ.seat === candidate.controller;
      // CR 725.2, 603.2b: the active player is the monarch as the step begins.
      if (trigger.whose === 'monarch') return state.monarch !== null && occ.seat === state.monarch;
      // CR 303.4m, 603.2b (Tenuous Truce): "enchanted opponent's end step": the turn of the player the Aura is attached to.
      if (trigger.whose === 'enchantedPlayer') {
        return candidate.attachedToPlayer !== undefined && occ.seat === candidate.attachedToPlayer;
      }
      // CR 303.4b, 301.5a, 603.2b (Righteous Authority): "the draw step of enchanted creature's controller": the turn of whoever controls the permanent this Aura is attached to.
      if (trigger.whose === 'enchantedController') {
        const host =
          candidate.attachedTo === null ? undefined : state.objects[candidate.attachedTo];
        return (
          host !== undefined &&
          host.zone === 'battlefield' &&
          controllerOf(state, host) === occ.seat
        );
      }
      return trigger.whose === 'each' || occ.seat !== candidate.controller;
    case 'drawn':
      if (!actorQualifies(state, trigger, occ.seat, candidate)) return false;
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 303.4m, 121.1, 603.2 (Curse of Fool's Wisdom): "Whenever enchanted player draws a card": the player this Aura is attached to; attached to no player, no trigger.
      if (trigger.who === 'enchantedPlayer') {
        if (candidate.attachedToPlayer === undefined || occ.seat !== candidate.attachedToPlayer)
          return false;
      }
      // CR 504.1 (Orcish Bowmasters): "except the first one they draw in each of their draw steps".
      if (trigger.exceptFirstInDrawStep === true && occ.firstInDrawStep === true) return false;
      // CR 504.1, 121.1 (Wiretapping): "your first card during each of your draw steps": only the first draw the active player makes in their draw step.
      if (trigger.firstInDrawStep === true && occ.firstInDrawStep !== true) return false;
      return trigger.nth === undefined || occ.nth === trigger.nth;
    case 'dealsCombatDamage': {
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller) {
        return false;
      }
      if (!matchesWhat(state, trigger.what, subject, candidate)) return false;
      const to = occ.damaged;
      if (to === undefined) return false;
      if (trigger.to === 'any') return true;
      if (trigger.to === 'player') return to.kind === 'player';
      if (trigger.to === 'playerOrPlaneswalker') {
        // D-373: a player, or a planeswalker (a creature or a battle is not), read as it is or as it last was.
        if (to.kind === 'player') return true;
        const hit = objectOrLki(state, to.id);
        return hit !== null && derive(state, hit).types.includes('planeswalker');
      }
      if (trigger.to === 'playerOrBattle') {
        // A player, or a battle (a creature or a planeswalker is not), read as it is or as it last was.
        if (to.kind === 'player') return true;
        const hit = objectOrLki(state, to.id);
        return hit !== null && derive(state, hit).types.includes('battle');
      }
      if (trigger.to === 'opponent')
        return to.kind === 'player' && to.seat !== candidate.controller;
      // CR 108.3 (The Beast): the player damaged owns the source, as it is or as it last was.
      if (trigger.to === 'owner') return to.kind === 'player' && to.seat === subject?.owner;
      // CR 113.7a (Teysa, Envoy of Ghosts): "deals combat damage to you": the player damaged is the controller of the ability.
      if (trigger.to === 'you') return to.kind === 'player' && to.seat === candidate.controller;
      // A creature: the filter, when there is one, narrows it. It has not left yet (state-based
      // actions come after the damage), so it is read as it is, or as it last was if it already has.
      if (to.kind !== 'object') return false;
      const hit = objectOrLki(state, to.id);
      const hitFilter = trigger.filter ?? {};
      return (
        hit !== null &&
        matchesFilter(
          state,
          hit,
          { ...hitFilter, types: [...(hitFilter.types ?? []), 'creature'] },
          ctx,
        )
      );
    }
    case 'dealsDamage': {
      // CR 110.1, 120.3: "a permanent deals damage" is about a permanent (as it is, or as it last was on the battlefield), never a spell or an ability on the stack.
      if (subject?.zone !== 'battlefield') return false;
      if (!matchesWhat(state, trigger.what, subject, candidate)) return false;
      const damaged = occ.damaged;
      if (damaged === undefined) return false;
      if (trigger.to === 'any') return true;
      // CR 120.3: a creature, read as it is or as it last was (state-based actions come after the damage).
      if (trigger.to === 'creature') {
        if (damaged.kind !== 'object') return false;
        const hit = objectOrLki(state, damaged.id);
        return hit !== null && derive(state, hit).types.includes('creature');
      }
      if (damaged.kind !== 'player') return false;
      // CR 113.7a: "an opponent" is an opponent of the controller of the ability (of the host's controller, for an ability the Aura grants); "you" is that controller.
      if (trigger.to === 'you') return damaged.seat === candidate.controller;
      // CR 603.2, 608.2h (Hellish Rebuke): "deals damage to the player who cast ~": the player the resolving spell wrote into the ability it gave (none: it never triggers).
      if (trigger.to === 'spellCaster') return damaged.seat === trigger.caster;
      return trigger.to === 'player' || damaged.seat !== candidate.controller;
    }
    case 'damageToPlayerPrevented':
    case 'dealtDamageToPlayer': {
      const damaged = occ.damaged;
      if (damaged?.kind !== 'player') return false;
      // CR 113.7a (Awaken the Sky Tyrant): "a source an opponent controls": the controller of the source, as it is or as it last was, is not the controller of this ability.
      if (trigger.kind === 'dealtDamageToPlayer' && trigger.sourceController === 'opponent') {
        const by = occ.subject === null ? null : controllerOfSource(state, occ.subject);
        if (by === null || by === candidate.controller) return false;
      }
      // CR 607.2d (Sower of Discord): "one of the chosen players": either of the two players the permanent chose as it entered.
      if (trigger.who === 'enteredChosenPlayers') {
        const chosen: readonly SeatId[] = chosenOf(state, candidate.id)?.players ?? [];
        return chosen.includes(damaged.seat);
      }
      // CR 113.7a: "you" is the controller of the ability (of the host's controller, for an ability an Aura grants); "an opponent" is another player.
      if (trigger.who === 'you') return damaged.seat === candidate.controller;
      return trigger.who === 'player' || damaged.seat !== candidate.controller;
    }
    case 'noncombatDamageDealt': {
      // D-333: the source is controlled by the controller of this ability (`you`), and the player damaged is an opponent of it, or any player.
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      const damaged = occ.damaged;
      if (damaged?.kind !== 'player') return false;
      return trigger.to === 'player' || damaged.seat !== candidate.controller;
    }
    case 'leavesBattlefield':
      // D-135: one zone or several ("dies or is put into exile from the battlefield").
      if (trigger.to !== undefined) {
        const zones = typeof trigger.to === 'string' ? [trigger.to] : trigger.to;
        if (occ.toZone === undefined || !zones.includes(occ.toZone)) return false;
      }
      // CR 700.4: "without dying": it went to a zone other than a graveyard (a permanent that left the game with its owner has no zone, CR 603.6c).
      if (trigger.withoutDying === true && occ.toZone === 'graveyard') return false;
      return matchesWhat(state, trigger.what, subject, candidate);
    case 'upkeep':
    case 'endStep':
      // CR 603.2b: at the beginning of the step. "Your" means the active player is the controller.
      return trigger.whose === 'each' || occ.seat === candidate.controller;
    case 'tapsForMana':
      if (trigger.who === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.who === 'opponent' && occ.seat === candidate.controller) return false;
      return subject !== null && matchesFilter(state, subject, trigger.what, ctx);
    case 'permanentSacrificed': {
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.by === 'opponent' && occ.seat === candidate.controller) return false;
      // CR 603.2 (Szarel, Genesis Shepherd): "during your turn": the active player is the controller of this ability.
      if (trigger.duringTurn === 'you' && state.turn.activeSeat !== candidate.controller) {
        return false;
      }
      // CR 701.21a, 603.10a (Ordeal of Nylea): "When you sacrifice this Aura": the permanent sacrificed is the one with the ability.
      if (trigger.self === true) return occ.subject !== null && occ.subject === candidate.id;
      if (trigger.filter === undefined) return true;
      return subject !== null && matchesFilter(state, subject, trigger.filter, ctx);
    }
    case 'becomesTarget': {
      // CR 702.21a: "an opponent controls" is read against the controller of this ability.
      if (trigger.by === 'you' && occ.seat !== candidate.controller) return false;
      if (trigger.by === 'opponent' && occ.seat === candidate.controller) return false;
      // D-177: "becomes the target of a spell": the object that targeted it is on the stack as a spell, not as an ability.
      if (trigger.spellOnly === true) {
        const by = occ.subject === null ? null : objectOrLki(state, occ.subject);
        if (by?.stack?.kind !== 'spell') return false;
      }
      // CR 602.2 (Professor Hojo): "the target of an activated ability": the object that targeted it is on the stack as an activated ability.
      if (trigger.activatedOnly === true) {
        const by = occ.subject === null ? null : objectOrLki(state, occ.subject);
        if (by?.stack?.kind !== 'ability' || by.stack.ability?.kind !== 'activated') return false;
      }
      // "Whenever you or a permanent you control becomes the target": a player target counts only when it is the controller of this ability.
      if (occ.playerTarget !== undefined) return occ.playerTarget === candidate.controller;
      const target = occ.target === undefined ? null : objectOrLki(state, occ.target);
      if (!matchesWhat(state, trigger.what, target, candidate)) return false;
      // Nowhere to Run: "Ward abilities of those creatures don't trigger."
      if (trigger.ward === true && target !== null && losesHexproofAndWard(state, target)) {
        return false;
      }
      // CR 603.2c: "one or more": only the first permanent the same spell or ability targets that `what` names makes it trigger.
      return !(occ.earlierTargets ?? []).some((earlier) =>
        matchesWhat(state, trigger.what, objectOrLki(state, earlier), candidate),
      );
    }
    case 'choosesTargets':
      return true;
    case 'removesCounterWhileExiled':
      return false; // CR 113.6b: found from exile by `findLaterTriggers`, never matched on the battlefield
    case 'votingFinished':
      return true;
    case 'attacksCausesTrigger':
      return true; // Firebender Ascension: the occurrence is only made for an ability its creature's attack caused
    case 'ownShuffle':
      return true; // Widespread Panic: the occurrence is only made for a shuffle its own spell or ability caused
    case 'cleanupStep':
      return true;
    default: {
      const unreachable: never = trigger;
      return unreachable;
    }
  }
}

/**
 * CR 603.6c: the permanent a leaves-the-battlefield ability sees leave in `event`: one that moved from the battlefield to another zone (`toZone`), or a phased-in one that left
 * the game because its owner did (CR 800.4a), which went to no zone.
 */
function leftBattlefieldOccurrences(event: GameEvent): Occurrence[] {
  if (event.kind === 'permanentLeftGame') return [{ subject: event.object, seat: null }];
  return event.kind === 'zoneChanged' &&
    event.fromZone === 'battlefield' &&
    event.component !== true
    ? [{ subject: event.from, seat: null, toZone: event.toZone }]
    : [];
}

function isRelevant(event: GameEvent): boolean {
  switch (event.kind) {
    case 'permanentLeftGame':
      return true; // CR 603.6c: a permanent left the game with its owner
    case 'phasedOut':
      return true; // CR 702.26, 603.2 (The War Doctor): "whenever one or more other permanents phase out"
    case 'zoneChanged':
      // Entering (CR 603.6a) or leaving (CR 603.6c) the battlefield; D-229: leaving a graveyard, or exiled from a library or a graveyard.
      return (
        event.toZone === 'battlefield' ||
        event.fromZone === 'battlefield' ||
        (event.fromZone === 'graveyard' && event.toZone !== 'graveyard') ||
        (event.toZone === 'exile' && event.fromZone === 'library') ||
        // CR 406.1 (The War Doctor): a card put into exile from anywhere, the stack too.
        (event.toZone === 'exile' && event.fromZone === 'stack') ||
        // CR 603.2c (Hero of Bretagard): a card put into exile from a hand.
        (event.toZone === 'exile' && event.fromZone === 'hand') ||
        // CR 603.2 (Skola Grovedancer): a card put into a graveyard from anywhere.
        (event.toZone === 'graveyard' && event.fromZone !== 'graveyard')
      );
    case 'damageDealt':
      return true; // CR 510.2 (combat damage), 120.3 (D-133: "is dealt damage" reads any damage)
    case 'damagePrevented':
      return true; // CR 615.6 (Selfless Squire): "whenever damage that would be dealt to you is prevented"
    case 'scried':
    case 'surveiled':
    case 'librarySearched': // CR 701.23 (River Song): "whenever an opponent searches their library"
    case 'libraryShuffled': // CR 701.24 (Widespread Panic): "causes its controller to shuffle their library"
    case 'dieRolled': // CR 706.2 (Galadriel group 3): "whenever you roll a die's highest natural result"
    case 'diceRolled': // CR 706.1 (Vrondiss): "whenever you roll one or more dice"
    case 'coinFlipped': // CR 705.2 (Setzer): "whenever you win a coin flip"
    case 'drawRevealed': // CR 701.20a (Inquisitor Eisenhorn): "whenever you reveal a card this way"
    case 'clashWon': // CR 701.30d (Marvo, Deep Operative): "whenever you win a clash"
    case 'monarchChanged': // CR 725.3 (Custodi Lich): "whenever you become the monarch"
    case 'playerLost': // CR 104.3 (Share the Spoils): "whenever an opponent loses the game"
    case 'tokenCreated':
    case 'died':
    case 'sacrificed':
    case 'cardDrawn':
    case 'attackersDeclared':
    case 'blockersDeclared':
    case 'enteredBlocking': // CR 509.3c, 509.3d: a creature put onto the battlefield blocking
    case 'spellCast':
    case 'landPlayed': // CR 305.1: "whenever you play a card"
    case 'spellCopied': // D-218: "whenever you cast or copy"
    case 'exerted': // CR 701.43d
    case 'enlisted': // CR 702.154a
    case 'cycled':
    case 'discarded':
    case 'tapped':
    case 'untapped':
    case 'chapterAbilityResolved': // CR 714.2d: "Whenever the final chapter ability of a Saga you control resolves"
    case 'unattached': // CR 701.3d (Grafted Exoskeleton): "whenever this Equipment becomes unattached from a permanent"
    case 'attached': // CR 701.3 (Siona): "whenever an Aura you control becomes attached to ..."
    case 'transformed': // CR 701.27e
    case 'mutated': // CR 702.140d: "Whenever this creature mutates"
    case 'becameMonstrous': // CR 701.37: "When this creature becomes monstrous"
    case 'becameRenowned': // CR 702.112a: "When this creature becomes renowned"
    case 'becameCrewed': // CR 702.122e: "Whenever this Vehicle becomes crewed"
    case 'explored': // CR 701.44a
    case 'fought': // CR 701.14a (Foe-Razer Regent): "whenever a creature you control fights"
    case 'connived': // CR 701.50f
    case 'evolved': // CR 702.100b
    case 'tappedForMana':
    case 'becameTarget':
    case 'playerBecameTarget':
    case 'crimeCommitted':
    case 'giftGiven': // CR 702.174c
    case 'abilityActivated':
    case 'abilityTriggered': // CR 603.2 (Aboleth Spawn): "causes a triggered ability to trigger"
    case 'doorUnlocked': // CR 709.5h
    case 'controlChanged': // CR 613.1b (Risky Move): "when you gain control of this from another player"
    case 'exploited': // CR 702.110b
    case 'commanderMovedToCommandZone': // CR 903.9 (Myth Unbound): "whenever your commander is put into the command zone from anywhere"
    case 'turnedFaceUp': // CR 701.40b, 708.8
    case 'countered': // CR 701.6a: "counters a spell"
    case 'ringTempted':
    case 'proliferated': // CR 701.34a
    case 'dungeonCompleted': // CR 309.7, 701.49c
    case 'classLevelReached':
    case 'votesRevealed': // CR 701.38a: "whenever players finish voting"
      return true;
    case 'counterRemoved':
      return true; // CR 702.63a (Vanishing): "When the last time counter is removed from this permanent"
    case 'counterAdded':
      return true; // CR 714.2b (lore counters), CR 122.6 (D-149: counters put on a permanent)
    case 'lifeGained':
      return true; // CR 119.9 (D-149)
    case 'investigated':
      return true; // CR 701.16a (issue 128)
    case 'energyChanged':
      return true; // CR 107.14: "whenever you get one or more {E}"
    case 'poisonChanged':
    case 'experienceChanged':
    case 'radChanged':
      return true; // CR 122.6: counters put on a player ("on a permanent or player")
    case 'milled':
      return true; // CR 701.17a
    case 'lifeChanged':
      return true; // CR 119.3: a reduction of a life total is a loss ("whenever you lose life")
    case 'stepBegan':
      return TRIGGER_STEP_IDS.has(event.step); // includes upkeep and end
    default:
      return false;
  }
}

/**
 * CR 603.2c: the creatures of a declaration an `attackBatch` trigger counts (all of them when it names no filter). CR 508.1b, 506.3 (Frontier Warmonger): with
 * `attackingYourOpponents`, only those declared as attacking an opponent of `controller` as a player or a planeswalker an opponent controls. CR 508.1 (Frontline Medic): with
 * `includesSource`, none unless the permanent with the ability (`source`) is among them, as it counts too; with `includesEquipped`, none unless the creature it is attached to is.
 */
function attackBatchMembers(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'attackBatch' }>,
  occ: Pick<Occurrence, 'attackers' | 'attackersAt' | 'attackersAtPlayer' | 'seat'>,
  controller: SeatId,
  source: ObjectId,
  ctx: SelectContext,
): ObjectId[] {
  const attackers = occ.attackers ?? [];
  const opponents = trigger.attackingYourOpponents === true ? opponentsOf(state, controller) : [];
  const members = attackers.filter((id, i) => {
    // CR 508.1b (Trouble in Pairs): "attacks you with two or more creatures": the creatures counted are those declared as attacking the controller of the ability as a player.
    if (trigger.attackedYou === true && occ.attackersAtPlayer?.[i] !== controller) return false;
    // CR 508.1b, 508.6 (Karazikar): "attacks another one of your opponents": the creatures counted are those declared as attacking, as a player, an opponent of the controller other
    // than the attacking player.
    if (trigger.attackedOtherOpponent === true) {
      const at = occ.attackersAtPlayer?.[i];
      if (at === undefined || at === null || at === controller || at === occ.seat) return false;
    }
    // CR 508.1b, 508.6 (Zurzoth, Chaos Rider): "attack one or more players": the creatures counted are those declared as attacking a player, not a planeswalker or a battle.
    if (trigger.attackedPlayers === true) {
      const at = occ.attackersAtPlayer?.[i];
      if (at === undefined || at === null) return false;
    }
    if (trigger.attackingYourOpponents === true) {
      const at = occ.attackersAt?.[i];
      if (at === undefined || at === null || !opponents.includes(at)) return false;
    }
    if (trigger.what === undefined) return true;
    const creature = objectOrLki(state, id);
    return creature !== null && matchesFilter(state, creature, trigger.what, ctx);
  });
  if (trigger.includesSource === true && !members.includes(source)) return [];
  // CR 508.1, 301.5a (Glimmer Lens): "equipped creature and at least one other creature attack": the creature the permanent is attached to is one of those counted.
  if (trigger.includesEquipped === true) {
    const host = objectOrLki(state, source)?.attachedTo ?? null;
    if (host === null || !members.includes(host)) return [];
  }
  return members;
}

/** The battlefield as it was before the events happened, by undoing their zone changes. */
function battlefieldBefore(state: GameState, events: readonly GameEvent[]): ObjectId[] {
  let members: ObjectId[] = [...state.battlefield];
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const e = events[i];
    if (e?.kind === 'zoneChanged') {
      // CR 730.2b: a spell that merged with a permanent did not put anything onto the battlefield (its event is a component's).
      if (e.toZone === 'battlefield' && e.component !== true) {
        members = members.filter((m) => m !== e.to);
      }
      // D-277 (CR 712.21): a melded permanent that left is one permanent, though two events say where its cards went.
      if (e.fromZone === 'battlefield' && e.component !== true) members.push(e.from);
    } else if (e?.kind === 'tokenCreated') {
      members = members.filter((m) => m !== e.object);
    } else if (e?.kind === 'permanentLeftGame') {
      // CR 603.6c, 800.4a: it was on the battlefield before it left the game with its owner.
      members.push(e.object);
    } else if (e?.kind === 'phasedOut') {
      // CR 702.26d, 603.2: a permanent that phased out was on the battlefield for the events before.
      members.push(...e.objects.filter((m) => !members.includes(m)));
    }
  }
  return members;
}

/** The permanents that enter in the same event as `events[from]`: its own and those of the unbroken run of `simultaneous` entries that follows it. */
function simultaneousEntries(events: readonly GameEvent[], from: number): ObjectId[] {
  const entering: ObjectId[] = [];
  for (const e of events.slice(from)) {
    if (e.kind === 'zoneChanged' && e.toZone === 'battlefield') {
      if (e.simultaneous !== true) break;
      entering.push(e.to);
    } else if (e.kind === 'tokenCreated') {
      break;
    }
  }
  return entering;
}

/** Numeric order of object ids: the order objects came to exist, for a deterministic scan. */
function byAge(a: ObjectId, b: ObjectId): number {
  return Number(a.slice(1)) - Number(b.slice(1));
}

function leavesBattlefield(event: GameEvent): boolean {
  return (
    (event.kind === 'zoneChanged' && event.fromZone === 'battlefield') ||
    event.kind === 'permanentLeftGame' ||
    event.kind === 'died' ||
    event.kind === 'sacrificed'
  );
}

/**
 * Whether no card the filter of `trigger` names was put into the graveyard of `seat` before these events this turn (CR 603.2: "for the first time each turn"). `state` already holds
 * every entry of these events (`TurnLog.graveyardEntries`), so the ones before them are the log less the cards of these events that went into a graveyard. Only card types are
 * kept for an earlier entry, which is all a filter of this trigger reads (`validateCard`).
 */
function firstGraveyardEntryOfTurn(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'putIntoGraveyard' }>,
  events: readonly GameEvent[],
  seat: SeatId,
): boolean {
  const inEvents = events.filter(
    (e) =>
      e.kind === 'zoneChanged' &&
      e.toZone === 'graveyard' &&
      e.fromZone !== 'graveyard' &&
      e.card !== null,
  ).length;
  const log = state.turnLog.graveyardEntries;
  const types = trigger.filter?.types;
  const notTypes = trigger.filter?.notTypes;
  return !log
    .slice(0, Math.max(0, log.length - inEvents))
    .some(
      (entry) =>
        entry.seat === seat &&
        (types === undefined || types.every((t) => entry.types.includes(t))) &&
        (notTypes === undefined || !notTypes.some((t) => entry.types.includes(t))),
    );
}

/**
 * Whether no card the filter of `trigger` names was discarded by `seat` before these events this turn (CR 603.2c, 701.9a: "for the first time each turn"). `state` already holds
 * every discard of these events (`TurnLog.discards`), so the earlier ones are the log less the `discarded` events. Only card types are kept for an earlier card, which is all a
 * filter of this trigger reads (`validateCard`).
 */
/** CR 702.29c, 603.2 ("for the first time each turn"): `seat` cycled no card earlier this turn: the log less the `cycled` events being handled. */
function firstCycleOfTurn(state: GameState, events: readonly GameEvent[], seat: SeatId): boolean {
  const inEvents = events.filter((e) => e.kind === 'cycled').length;
  const log = state.turnLog.cycles ?? [];
  return !log.slice(0, Math.max(0, log.length - inEvents)).includes(seat);
}

function firstDiscardOfTurn(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'discarded' }>,
  events: readonly GameEvent[],
  seat: SeatId,
): boolean {
  const inEvents = events.filter((e) => e.kind === 'discarded').length;
  const log = state.turnLog.discards ?? [];
  const types = trigger.filter?.types;
  const notTypes = trigger.filter?.notTypes;
  return !log
    .slice(0, Math.max(0, log.length - inEvents))
    .some(
      (entry) =>
        entry.seat === seat &&
        // CR 701.9c: a card of no defined characteristics is no card of a kind.
        !(entry.unknown === true && (types !== undefined || notTypes !== undefined)) &&
        (types === undefined || types.every((t) => entry.types?.includes(t) === true)) &&
        (notTypes === undefined || !notTypes.some((t) => entry.types?.includes(t) === true)),
    );
}

/** The cards (as the objects they became) that left the graveyard of `seat` for another zone in these events (CR 400.7, 603.2c; D-232). */
function cardsThatLeftGraveyard(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'leftGraveyard' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
  only: ObjectId | undefined,
): ObjectId[] {
  return events.flatMap((e) =>
    e.kind === 'zoneChanged' && (only === undefined || e.from === only)
      ? occurrences(state, trigger, e, null).flatMap((occ) =>
          matches(state, trigger, occ, candidate) ? [e.to] : [],
        )
      : [],
  );
}

/**
 * The cards (as the objects they became in the graveyard) that the batch `putIntoGraveyard` trigger `trigger` names in these events (CR 603.2c, 404.1): each `zoneChanged` event
 * it matches (the cards of its controller's graveyard, from the library or from anywhere, that the filter names), in the order the cards were put there.
 */
function putIntoGraveyardCards(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'putIntoGraveyard' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
  lore: { readonly before: number; readonly after: number } | null,
): ObjectId[] {
  return events.flatMap((e) =>
    occurrences(state, trigger, e, lore).flatMap((occ) =>
      occ.subject !== null && matches(state, trigger, occ, candidate) ? [occ.subject] : [],
    ),
  );
}

/**
 * The cards (as the objects they became) that the batch `discarded` trigger `trigger` names in these events (CR 603.2c, 701.9a; Lorehold group 1): each `discarded` event it
 * matches (whose discard, `another`, the filter), in the order the cards were discarded.
 */
function discardedCards(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'discarded' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
  lore: { readonly before: number; readonly after: number } | null,
): ObjectId[] {
  return events.flatMap((e) =>
    occurrences(state, trigger, e, lore).flatMap((occ) =>
      occ.subject !== null && matches(state, trigger, occ, candidate) ? [occ.subject] : [],
    ),
  );
}

/**
 * The permanents (as the objects they became) that the batch `entersBatch` trigger `trigger` names in these events (CR 603.2c, 603.6a; Twilight Diviner): each permanent that entered
 * in them that the filter (and `fromGraveyard`) names, in the order they entered, for "a copy of one of them".
 */
function enteredBatchCards(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'entersBatch' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
): ObjectId[] {
  return events.flatMap((e, index) =>
    occurrences(state, trigger, e, null, { events, index }).flatMap((occ) =>
      occ.subject !== null && matches(state, trigger, occ, candidate) ? [occ.subject] : [],
    ),
  );
}

/** The creatures (by the id each had on the battlefield) that the batch `diesBatch` trigger `trigger` names in these events (CR 603.10a). */
function diedBatchCards(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'diesBatch' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
): ObjectId[] {
  return events.flatMap((e) =>
    occurrences(state, trigger, e, null).flatMap((occ) =>
      occ.subject !== null && matches(state, trigger, occ, candidate) ? [occ.subject] : [],
    ),
  );
}

/**
 * The cards and permanents (as the exile objects they became) that the batch `exiledBatch` trigger `trigger` names in these events (CR 603.2c, 406.1; Hero of Bretagard): each card put into
 * exile from the controller's hand and each permanent a spell or ability the controller controls exiled, in order.
 */
function exiledBatchCards(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'exiledBatch' }>,
  events: readonly GameEvent[],
  candidate: Candidate,
): ObjectId[] {
  return events.flatMap((e) =>
    occurrences(state, trigger, e, null).flatMap((occ) =>
      occ.card !== undefined && matches(state, trigger, occ, candidate) ? [occ.card] : [],
    ),
  );
}

/** Every triggered ability that the events trigger, in event order (CR 603.2). */
export function findTriggers(state: GameState, events: readonly GameEvent[]): PendingTrigger[] {
  if (!events.some(isRelevant)) return [];
  const cache = new Map<ObjectId, Candidate | null>();
  const candidateOf = (id: ObjectId): Candidate | null => {
    if (!cache.has(id)) cache.set(id, candidateFor(state, id));
    return cache.get(id) ?? null;
  };
  const found: PendingTrigger[] = [];
  // CR 603.2c (D-206): a batch trigger of dying permanents triggers once for the events it is looking at, whichever of them it noticed first.
  const batched = new Set<string>();
  // CR 113.6b (D-151): "Whenever a Dragon you control enters, you may pay {R}. If you do, return this card from your graveyard to your hand."
  const yard = graveyardTriggerCards(state);
  let members = battlefieldBefore(state, events).sort(byAge);
  // The battlefield just before a run of simultaneous departures (CR 603.10a).
  let beforeDepartures: ObjectId[] | null = null;

  for (const [eventIndex, event] of events.entries()) {
    if (leavesBattlefield(event)) {
      beforeDepartures ??= [...members];
    } else beforeDepartures = null;
    if (event.kind === 'zoneChanged') {
      if (event.fromZone === 'battlefield') members = members.filter((m) => m !== event.from);
      if (event.toZone === 'battlefield') {
        // CR 603.6a (D-272): one event puts several permanents onto the battlefield, and every one of them is checked for the triggers of all.
        const entering =
          event.simultaneous === true ? simultaneousEntries(events, eventIndex) : [event.to];
        members = [...new Set([...members, ...entering])].sort(byAge);
      }
    } else if (event.kind === 'tokenCreated') {
      members = [...members, event.object].sort(byAge);
    } else if (event.kind === 'permanentLeftGame') {
      members = members.filter((m) => m !== event.object);
    } else if (event.kind === 'phasedOut') {
      // CR 702.26b: from here on it is treated as though it does not exist, and its abilities trigger on nothing.
      members = members.filter((m) => !event.objects.includes(m));
    }
    if (!isRelevant(event)) continue;
    const lore = loreChange(state, events, eventIndex);

    // Both the current battlefield and the one before departures can hold the source. A spell that was
    // just cast holds the abilities that work on the stack ("When you cast this spell", CR 702.85a).
    const castObject = event.kind === 'spellCast' ? event.object : null;
    // CR 702.29c (D-179): the card that was just cycled, in the graveyard (or exile) it wound up in.
    const cycledObject = event.kind === 'cycled' ? event.object : null;
    // CR 603.6c: the card that was just put into a graveyard, for its own "When ~ is put into a graveyard from anywhere".
    const graveyardEntry =
      event.kind === 'zoneChanged' && event.toZone === 'graveyard' && event.fromZone !== 'graveyard'
        ? event.to
        : null;
    const pool = [
      ...new Set([
        ...members,
        ...(beforeDepartures ?? []),
        ...(castObject === null ? [] : [castObject]),
        ...(cycledObject === null ? [] : [cycledObject]),
        ...(graveyardEntry === null ? [] : [graveyardEntry]),
        ...yard,
      ]),
    ].sort(byAge);
    for (const id of pool) {
      const candidate = candidateOf(id);
      if (!candidate) continue;
      for (const { index, ability } of candidate.triggered) {
        // A graveyard ability looking back at a death must already have been in that zone.
        if (
          ability.functionsIn === 'graveyard' &&
          LOOK_BACK.has(ability.trigger.kind) &&
          events.some((e, entryIndex) => {
            if (e.kind !== 'zoneChanged' || e.to !== id || e.toZone !== 'graveyard') return false;
            const departed =
              event.kind === 'died'
                ? event.object
                : event.kind === 'zoneChanged'
                  ? event.from
                  : event.kind === 'sacrificed'
                    ? event.permanent
                    : null;
            const together = departed === null ? undefined : state.lki[departed]?.departedTogether;
            return (
              entryIndex >= eventIndex || departed === e.from || together?.includes(e.from) === true
            );
          })
        )
          continue;
        const lookBack = LOOK_BACK.has(ability.trigger.kind);
        const fromStack = ability.trigger.kind === 'castSpell' && ability.trigger.self === true;
        const checked = lookBack ? (beforeDepartures ?? members) : members;
        // A `self` cast trigger is found on the spell itself, on the stack, and nowhere else.
        if (ability.trigger.kind === 'cycled' ? id !== cycledObject : false) continue;
        // The card put into a graveyard has its own entry trigger in any zone it works from; the others look at the battlefield (or the graveyard).
        const selfEntry = isSelfGraveyardEntry(ability.trigger);
        if (selfEntry ? id !== graveyardEntry : false) continue;
        if (
          fromStack
            ? id !== castObject
            : ability.trigger.kind !== 'cycled' &&
              !selfEntry &&
              !checked.includes(id) &&
              !yard.includes(id)
        ) {
          continue;
        }
        // CR 603.2c (Lorehold group 1): "Whenever you discard one or more nonland cards": every card of these events the trigger names, for "exile one of them".
        // The same for "Whenever one or more cards are put into your graveyard from your library": "those cards" (`cardTypesAmongTriggerCards`).
        const discardedBatch =
          ability.trigger.kind === 'discarded' && ability.trigger.batch === true
            ? discardedCards(state, ability.trigger, events, candidate, lore)
            : ability.trigger.kind === 'putIntoGraveyard' && ability.trigger.batch === true
              ? putIntoGraveyardCards(state, ability.trigger, events, candidate, lore)
              : ability.trigger.kind === 'entersBatch'
                ? enteredBatchCards(state, ability.trigger, events, candidate)
                : ability.trigger.kind === 'exiledBatch'
                  ? exiledBatchCards(state, ability.trigger, events, candidate)
                  : // The Skullspore Nexus (CR 603.10a): "those creatures" are every creature of the batch that died, only for an ability that reads them.
                    ability.trigger.kind === 'diesBatch' &&
                      JSON.stringify(ability.effect ?? null).includes('"diedBatchTotalPower"')
                    ? diedBatchCards(state, ability.trigger, events, candidate)
                    : null;
        for (const occ of occurrences(state, ability.trigger, event, lore, {
          events,
          index: eventIndex,
          // Only an ability of a permanent: a card in a graveyard or a spell on the stack is none.
          ...(objectOrLki(state, id)?.zone === 'battlefield'
            ? { abilityOf: candidate.controller }
            : {}),
        })) {
          if (!matches(state, ability.trigger, occ, candidate)) continue;
          // CR 603.2, 613.1b (Khârn the Betrayer): "When you lose control of this": the ability is the one of the player who lost control, not of the one who controls the permanent now.
          const trigController: SeatId =
            ability.trigger.kind === 'losesControlOfThis' && occ.seat !== null
              ? occ.seat
              : candidate.controller;
          // CR 709.5h: "When you unlock this door" is an ability of one half: it triggers when that half is unlocked and not when the other one is.
          if (
            ability.trigger.kind === 'doorUnlocked' &&
            !isAbilityOfDoor(state, id, ability, occ.door)
          ) {
            continue;
          }
          if (
            ability.trigger.kind === 'putIntoGraveyard' &&
            ability.trigger.firstTimeEachTurn === true &&
            !firstGraveyardEntryOfTurn(state, ability.trigger, events, trigController)
          ) {
            continue;
          }
          if (
            ability.trigger.kind === 'cyclesCard' &&
            ability.trigger.firstTimeEachTurn === true &&
            !firstCycleOfTurn(state, events, trigController)
          ) {
            continue;
          }
          if (
            ability.trigger.kind === 'discarded' &&
            ability.trigger.firstTimeEachTurn === true &&
            !firstDiscardOfTurn(state, ability.trigger, events, trigController)
          ) {
            continue;
          }
          if (
            (ability.trigger.kind === 'discarded' && ability.trigger.batch === true) ||
            (ability.trigger.kind === 'permanentSacrificed' && ability.trigger.batch === true) ||
            ability.trigger.kind === 'diesBatch' ||
            ability.trigger.kind === 'leavesBatch' ||
            ability.trigger.kind === 'entersBatch' ||
            (ability.trigger.kind === 'becomesTapped' && ability.trigger.batch === true) ||
            // CR 603.2c: "Whenever one or more opponents lose life": one trigger for the losses of these events, however many players lost life.
            (ability.trigger.kind === 'lifeLost' && ability.trigger.batch === true) ||
            // CR 603.2c (Invisible Woman, Sue Storm): "one or more counters on one or more other Heroes": one trigger for the counters these events put on.
            (ability.trigger.kind === 'countersAdded' && ability.trigger.batch === true) ||
            (ability.trigger.kind === 'leftGraveyard' && ability.trigger.each !== true) ||
            ability.trigger.kind === 'exiledFromLibraryOrGraveyard' ||
            ability.trigger.kind === 'exiledBatch' ||
            ability.trigger.kind === 'phasedOutBatch' ||
            (ability.trigger.kind === 'putIntoGraveyard' && ability.trigger.batch === true)
          ) {
            const key = `${id}:${index}`;
            if (batched.has(key)) continue;
            batched.add(key);
          }
          // CR 702.155a (D-151): read ahead, the turn the Saga entered, lets only the chapter its lore counters say trigger.
          const holder = state.objects[id];
          if (
            occ.chapter !== undefined &&
            holder !== undefined &&
            readAheadBlocks(state, id, occ.chapter, derive(state, holder).abilities)
          ) {
            continue;
          }
          // CR 603.4: with an intervening "if" the ability triggers only if the condition is true
          // now; otherwise it does nothing, so no pending trigger is made.
          if (
            ability.interveningIf !== undefined &&
            !evaluateCondition(state, ability.interveningIf, {
              controller: trigController,
              source: id,
              spellCouldTarget: spellCouldTargetCheck(
                state,
                trigController,
                id,
                occ.subject ?? undefined,
              ),
              ...(occ.subject === null ? {} : { triggerSubject: occ.subject }),
              ...(occ.player === undefined ? {} : { triggerPlayer: occ.player }),
              ...(occ.attackedAt === undefined ? {} : { triggerAttackedAt: occ.attackedAt }),
              ...(occ.attacked === undefined ? {} : { triggerAttacked: occ.attacked }),
              // CR 603.4, 120.10: "if that creature was dealt excess damage this turn".
              ...(occ.damaged?.kind === 'object' ? { triggerDamagedObject: occ.damaged.id } : {}),
            })
          ) {
            continue;
          }
          // CR 603.2 (D-145): "attacks while you don't control another Dinosaur": part of the event, read only now.
          if (
            ability.triggerCondition !== undefined &&
            !evaluateCondition(state, ability.triggerCondition, {
              controller: trigController,
              source: id,
              ...(occ.subject === null ? {} : { triggerSubject: occ.subject }),
              ...(occ.player === undefined ? {} : { triggerPlayer: occ.player }),
              ...(occ.attacked === undefined ? {} : { triggerAttacked: occ.attacked }),
            })
          ) {
            continue;
          }
          // CR 603.3d, 701.22 (D-513): "tap up to X target nonland permanents, where X is the number of cards looked at": fixed as the ability triggers.
          const fixed = withTriggerAmount(state, ability, occ.damage ?? 0, {
            controller: trigController,
            source: id,
          });
          // CR 122.6, 603.3d (Bold Plagiarist): "the same kind of counters" is written into the ability as it goes on the stack.
          const withKind =
            fixed === null || occ.counter === undefined
              ? fixed
              : withCounterKind(fixed, occ.counter);
          if (withKind === null) continue;
          found.push({
            source: id,
            controller: trigController,
            abilityIndex: index,
            ability: withKind,
            subject: occ.subject,
            ...eventPlayer(ability, occ),
            ...(occ.damage === undefined ? {} : { damage: occ.damage }),
            // CR 508.1 (issue 81, The Ur-Sphinx): "that many" is the creatures of the declaration the batch trigger counted.
            ...(ability.trigger.kind === 'attackBatch' && occ.attackers !== undefined
              ? {
                  damage: attackBatchMembers(state, ability.trigger, occ, trigController, id, {
                    controller: trigController,
                    source: id,
                  }).length,
                  // CR 508.1, 603.2c (Vrestin): "each of them" are the creatures counted (`triggerSources`).
                  // Only for an ability that reads them: otherwise the triggers of several players stay identical and are not ordered (CR 603.3b).
                  ...(JSON.stringify(ability.effect ?? null).includes('"triggerSources"')
                    ? {
                        cards: attackBatchMembers(state, ability.trigger, occ, trigController, id, {
                          controller: trigController,
                          source: id,
                        }),
                      }
                    : {}),
                }
              : {}),
            ...(occ.targetCount === undefined ? {} : { targetCount: occ.targetCount }),
            // CR 702.25a: "the blocking creature" is the creature this occurrence is about.
            ...(occ.blocker === undefined ? {} : { cards: [occ.blocker] }),
            ...(occ.blocked === undefined ? {} : { cards: [occ.blocked] }),
            ...(occ.attachedHost === undefined ? {} : { cards: [occ.attachedHost] }),
            // CR 603.2, 113.7a (Vraska the Unseen): "destroy that creature" is the source of the damage this occurrence is about.
            ...(ability.trigger.kind === 'dealtDamage' && occ.damageSource !== undefined
              ? { cards: [occ.damageSource] }
              : {}),
            ...(occ.chapter === undefined ? {} : { chapter: occ.chapter }),
            // CR 303.4m, 508.1b, 508.6 (Archnemesis): "Whenever you attack enchanted player, that player loses 2 life": the one player the Aura enchants, which is what "that player" names, even
            // when the declaration attacked other players too (and whatever the Aura enchants by the time the ability resolves).
            ...(ability.trigger.kind === 'attackBatch' &&
            ability.trigger.attackedEnchantedPlayer === true &&
            candidate.attachedToPlayer !== undefined
              ? { attacked: [candidate.attachedToPlayer] }
              : ability.trigger.kind === 'attackBatch' &&
                  ability.trigger.attackedPlayers === true &&
                  occ.attackers !== undefined
                ? {
                    // CR 508.6, 603.2c (Zurzoth): "those players" are the players the counted creatures attack, each once.
                    attacked: [
                      ...new Set(
                        attackBatchMembers(state, ability.trigger, occ, trigController, id, {
                          controller: trigController,
                          source: id,
                        }).flatMap((member) => {
                          const at = occ.attackersAtPlayer?.[occ.attackers?.indexOf(member) ?? -1];
                          return at === undefined || at === null ? [] : [at];
                        }),
                      ),
                    ],
                  }
                : occ.attacked === undefined
                  ? {}
                  : { attacked: occ.attacked }),
            // CR 603.2c: "those creatures" of a batch that counts only the creatures attacking an opponent are those, not every creature declared.
            ...(occ.attackers === undefined || ability.trigger.kind !== 'attackBatch'
              ? {}
              : {
                  attackers:
                    ability.trigger.attackingYourOpponents === true ||
                    // Vulpine Harvester: "their total power" is that of the creatures the batch counts, not of every creature declared.
                    JSON.stringify(ability.effect).includes('"attackersTotalPower"')
                      ? attackBatchMembers(state, ability.trigger, occ, trigController, id, {
                          controller: trigController,
                          source: id,
                        })
                      : occ.attackers,
                }),
            ...(occ.attackedAt === undefined ? {} : { attackedAt: occ.attackedAt }),
            ...(occ.damaged?.kind === 'object' && readsTriggerDamagedObject(ability)
              ? { damagedObject: occ.damaged.id }
              : {}),
            ...(occ.votes === undefined ? {} : { votes: occ.votes }),
            // D-232: "become a copy of an artifact or creature card from among those cards": every card of the player that left the graveyard in these events.
            ...(ability.trigger.kind === 'leftGraveyard'
              ? {
                  cards: cardsThatLeftGraveyard(
                    state,
                    ability.trigger,
                    events,
                    candidate,
                    ability.trigger.each === true ? occ.card : undefined,
                  ),
                }
              : {}),
            ...(discardedBatch === null ? {} : { cards: discardedBatch }),
            // CR 603.2c (Hero of Bretagard): "that many" is the cards and permanents exiled in these events, however the trigger was noticed.
            // So is the "that much" of the permanents that entered together (Ingenious Artillerist), read only where the ability names it.
            // CR 603.2c: and of "you discard one or more cards" is how many were discarded, read only where the ability names it.
            ...((ability.trigger.kind === 'exiledBatch' ||
              ((ability.trigger.kind === 'entersBatch' || ability.trigger.kind === 'discarded') &&
                readsTriggerDamage(ability))) &&
            discardedBatch !== null
              ? { damage: discardedBatch.length }
              : {}),
          });
        }
      }
    }
  }
  found.push(...batchTriggers(state, events, members, candidateOf));
  found.push(...sourceDamageBatchTriggers(state, events, members, candidateOf));
  return found;
}

/**
 * CR 603.2c (D-139): "Whenever one or more [creatures] you control deal combat damage to a player": the combat damage dealt in one step is
 * one event, so the ability triggers once for each player damaged in these events, if at least `atLeast` different sources the trigger's
 * filter names damaged that player. Prevented damage has no event (CR 603.2g). The sources are read as they are (a creature destroyed by the
 * same damage is still on the battlefield until state-based actions are checked).
 */
function batchTriggers(
  state: GameState,
  events: readonly GameEvent[],
  members: readonly ObjectId[],
  candidateOf: (id: ObjectId) => Candidate | null,
): PendingTrigger[] {
  const everyDamage = events.flatMap((e) =>
    e.kind === 'damageDealt' && e.to.kind === 'player' && e.amount > 0
      ? [{ source: e.source, seat: e.to.seat, amount: e.amount, combat: e.combat === true }]
      : [],
  );
  const damage = everyDamage.filter((d) => d.combat);
  if (everyDamage.length === 0) return [];
  const found: PendingTrigger[] = [];
  for (const id of members) {
    const candidate = candidateOf(id);
    if (!candidate) continue;
    for (const { index, ability } of candidate.triggered) {
      const trigger = ability.trigger;
      if (trigger.kind === 'damageBatch') {
        found.push(
          ...damageBatchTriggers(state, everyDamage, id, index, ability, trigger, candidate),
        );
        continue;
      }
      if (trigger.kind !== 'combatDamageBatch' || damage.length === 0) continue;
      if (trigger.to === 'opponents' || trigger.to === 'players') {
        found.push(
          ...opponentsCombatBatchTriggers(
            state,
            events,
            damage,
            id,
            index,
            ability,
            trigger,
            candidate,
          ),
        );
        continue;
      }
      const seats = [...new Set(damage.map((d) => d.seat))];
      for (const seat of seats) {
        if (trigger.to === 'opponent' && seat === candidate.controller) continue;
        if (trigger.to === 'you' && seat !== candidate.controller) continue;
        // CR 725.2: "while you're the monarch" is true as the damage is dealt, which is before the monarch moves to the player who dealt it.
        if (trigger.whileMonarch === true) {
          const moved = events.find((e) => e.kind === 'monarchChanged');
          const monarchThen = moved?.kind === 'monarchChanged' ? moved.from : state.monarch;
          if (monarchThen !== candidate.controller) continue;
        }
        const sources = [
          ...new Set(damage.filter((d) => d.seat === seat).map((d) => d.source)),
        ].filter((source) => {
          const obj = objectOrLki(state, source);
          return (
            obj !== null &&
            matchesFilter(state, obj, trigger.what, {
              controller: candidate.controller,
              source: candidate.id,
            })
          );
        });
        if (sources.length < (trigger.atLeast ?? 1)) continue;
        // "that damage" (issue 103, CR 603.2c, 510.2): all the combat damage the sources the trigger names dealt to that player in these events.
        const dealt = damage
          .filter((d) => d.seat === seat && sources.includes(d.source))
          .reduce((sum, d) => sum + d.amount, 0);
        if (
          ability.interveningIf !== undefined &&
          !evaluateCondition(state, ability.interveningIf, {
            controller: candidate.controller,
            source: id,
            triggerPlayer: seat, // the player damaged: "if that player controls more creatures than you"
          })
        ) {
          continue;
        }
        if (
          ability.triggerCondition !== undefined &&
          !evaluateCondition(state, ability.triggerCondition, {
            controller: candidate.controller,
            source: id,
            triggerPlayer: seat,
          })
        ) {
          continue;
        }
        found.push({
          source: id,
          controller: candidate.controller,
          abilityIndex: index,
          ability,
          subject: null,
          player: seat,
          cards: sources,
          ...(readsTriggerDamage(ability) ? { damage: dealt } : {}),
        });
      }
    }
  }
  return found;
}

/**
 * Issue 508 (Mindblade Render, CR 510.2, 603.2c): "whenever your opponents are dealt combat damage, if any of that damage was dealt by a Warrior": once for the whole event, not once for
 * each opponent. All combat damage is dealt at once (CR 510.2) and the official ruling of the card says the ability "triggers only once, regardless of how many opponents were dealt
 * damage, how much damage they were dealt, or how many Warriors dealt damage". The sources are any player's: a Warrior of one opponent that damages another opponent counts. The
 * damage the controller of the ability is dealt is not part of it (they are not their own opponent). `damage` is all the damage those sources dealt to the opponents.
 */
function opponentsCombatBatchTriggers(
  state: GameState,
  events: readonly GameEvent[],
  damage: readonly { readonly source: ObjectId; readonly seat: SeatId; readonly amount: number }[],
  id: ObjectId,
  index: number,
  ability: TriggeredAbility,
  trigger: Extract<Trigger, { kind: 'combatDamageBatch' }>,
  candidate: Candidate,
): PendingTrigger[] {
  // CR 725.2: "while you're the monarch" is true as the damage is dealt, before the monarch moves to the player who dealt it.
  if (trigger.whileMonarch === true) {
    const moved = events.find((e) => e.kind === 'monarchChanged');
    const monarchThen = moved?.kind === 'monarchChanged' ? moved.from : state.monarch;
    if (monarchThen !== candidate.controller) return [];
  }
  // `players` (Contaminant Grafter, CR 603.2c): the same once-per-event trigger, the controller's own damage included.
  const toOpponents = damage.filter(
    (d) => trigger.to === 'players' || d.seat !== candidate.controller,
  );
  const sources = [...new Set(toOpponents.map((d) => d.source))].filter((source) => {
    const obj = objectOrLki(state, source);
    return (
      obj !== null &&
      matchesFilter(state, obj, trigger.what, {
        controller: candidate.controller,
        source: candidate.id,
      })
    );
  });
  if (sources.length < (trigger.atLeast ?? 1)) return [];
  const [first] = toOpponents;
  if (first === undefined) return [];
  const context = { controller: candidate.controller, source: id };
  if (
    (ability.interveningIf !== undefined &&
      !evaluateCondition(state, ability.interveningIf, context)) ||
    (ability.triggerCondition !== undefined &&
      !evaluateCondition(state, ability.triggerCondition, context))
  ) {
    return [];
  }
  const from = toOpponents.filter((d) => sources.includes(d.source));
  // CR 603.2c (Hordewing Skaab): "the number of opponents dealt damage this way" is the opponents the named sources damaged in this event; it travels as the event's number.
  const dealt = JSON.stringify([ability.effect, ability.modes ?? []]).includes(
    '"triggerDamagedPlayerCount"',
  )
    ? new Set(from.map((d) => d.seat)).size
    : from.reduce((sum, d) => sum + d.amount, 0);
  return [
    {
      source: id,
      controller: candidate.controller,
      abilityIndex: index,
      ability,
      subject: null,
      player: first.seat,
      cards: sources,
      ...(readsTriggerDamage(ability) ? { damage: dealt } : {}),
    },
  ];
}

/**
 * CR 120.2, 603.2, 113.7a (Ghyrson Starn, The Red Terror): whether a source of damage is one a `sourceDealsDamage` trigger names: a source the controller of the ability controls (as it is, or as
 * it last was), not the permanent with the ability itself when the trigger says "another", and one of the colors the trigger names, if it names any.
 */
function damageSourceMatches(
  state: GameState,
  trigger: Extract<Trigger, { kind: 'sourceDealsDamage' }>,
  source: ObjectId,
  candidate: Candidate,
): boolean {
  if (controllerOfSource(state, source) !== candidate.controller) return false;
  if (trigger.another === true && source === candidate.id) return false;
  if (trigger.colors === undefined) return true;
  const obj = objectOrLki(state, source);
  return (
    obj !== null &&
    matchesFilter(
      state,
      obj,
      // A filter reads the battlefield unless it names a zone: the source may be a spell on the stack, or in the zone it moved to.
      { colors: trigger.colors, zone: obj.zone },
      { controller: candidate.controller, source: candidate.id },
    )
  );
}

/**
 * CR 603.2c, 120.2 (The Red Terror): "Whenever a red source you control deals damage to one or more permanents and/or players": the damage of one run of events is the event of its source,
 * so the ability triggers once for each source the trigger names that dealt damage in it, however many permanents and players it hurt. Prevented damage has no event (CR 603.2g).
 */
function sourceDamageBatchTriggers(
  state: GameState,
  events: readonly GameEvent[],
  members: readonly ObjectId[],
  candidateOf: (id: ObjectId) => Candidate | null,
): PendingTrigger[] {
  const sources = [
    ...new Set(events.flatMap((e) => (e.kind === 'damageDealt' && e.amount > 0 ? [e.source] : []))),
  ];
  if (sources.length === 0) return [];
  const found: PendingTrigger[] = [];
  for (const id of members) {
    const candidate = candidateOf(id);
    if (!candidate) continue;
    for (const { index, ability } of candidate.triggered) {
      const trigger = ability.trigger;
      if (trigger.kind !== 'sourceDealsDamage' || trigger.batch !== true) continue;
      for (const source of sources) {
        if (!damageSourceMatches(state, trigger, source, candidate)) continue;
        if (
          ability.interveningIf !== undefined &&
          !evaluateCondition(state, ability.interveningIf, {
            controller: candidate.controller,
            source: id,
          })
        ) {
          continue;
        }
        found.push({
          source: id,
          controller: candidate.controller,
          abilityIndex: index,
          ability,
          subject: null,
        });
      }
    }
  }
  return found;
}

/**
 * CR 120.2, 603.2c (Francisco, Malcolm): the triggers of one `damageBatch` ability for the damage of any kind that players were dealt in one run of events. The sources are the
 * permanents the trigger's filter names, read as they are or as they last were, "you" in the filter being the controller of the ability; at least `atLeast` different ones must
 * have damaged the same player. `to: 'player'` triggers once for each player damaged, `to: 'opponents'` once for the run, counting the opponents damaged (`damage` of the trigger).
 */
function damageBatchTriggers(
  state: GameState,
  damage: readonly { readonly source: ObjectId; readonly seat: SeatId; readonly amount: number }[],
  id: ObjectId,
  index: number,
  ability: TriggeredAbility,
  trigger: Extract<Trigger, { kind: 'damageBatch' }>,
  candidate: Candidate,
): PendingTrigger[] {
  const seats: SeatId[] = [];
  const sourcesOf = new Map<SeatId, ObjectId[]>();
  for (const seat of new Set(damage.map((d) => d.seat))) {
    if (trigger.to === 'opponents' && seat === candidate.controller) continue;
    const sources = [...new Set(damage.filter((d) => d.seat === seat).map((d) => d.source))].filter(
      (source) => {
        const obj = objectOrLki(state, source);
        return (
          obj !== null &&
          matchesFilter(state, obj, trigger.what, { controller: candidate.controller, source: id })
        );
      },
    );
    if (sources.length < (trigger.atLeast ?? 1)) continue;
    seats.push(seat);
    sourcesOf.set(seat, sources);
  }
  const base = {
    source: id,
    controller: candidate.controller,
    abilityIndex: index,
    ability,
    subject: null,
  };
  const conditionContext = (seat: SeatId) => ({
    controller: candidate.controller,
    source: id,
    triggerPlayer: seat,
  });
  if (trigger.to === 'opponents') {
    const [first] = seats;
    if (first === undefined) return [];
    return [{ ...base, player: first, damage: seats.length, damaged: seats }];
  }
  return seats.flatMap((seat) => {
    if (
      ability.interveningIf !== undefined &&
      !evaluateCondition(state, ability.interveningIf, conditionContext(seat))
    ) {
      return [];
    }
    if (
      ability.triggerCondition !== undefined &&
      !evaluateCondition(state, ability.triggerCondition, conditionContext(seat))
    ) {
      return [];
    }
    return [{ ...base, player: seat, cards: sourcesOf.get(seat) ?? [] }];
  });
}

/**
 * CR 603.4, 603.2 (Fight for the Throne, Okoye): the intervening "if" and the test of the event of a delayed ability, read as it triggers: "When the creature dies this turn, if you control
 * your commander, ..." and "Whenever that creature attacks the monarch this turn, ...". Both are read for the controller of the ability, with the object and the players the event is about.
 */
function delayedConditionsHold(
  state: GameState,
  delayed: DelayedTrigger,
  occ: Occurrence,
): boolean {
  const ability = delayed.ability;
  const tests = [ability.interveningIf, ability.triggerCondition].filter(
    (c): c is Condition => c !== undefined,
  );
  return tests.every((condition) =>
    evaluateCondition(state, condition, {
      controller: delayed.controller,
      source: delayed.source,
      ...(occ.subject === null ? {} : { triggerSubject: occ.subject }),
      ...(occ.player === undefined ? {} : { triggerPlayer: occ.player }),
      ...(occ.attackedAt === undefined ? {} : { triggerAttackedAt: occ.attackedAt }),
      ...(occ.attacked === undefined ? {} : { triggerAttacked: occ.attacked }),
    }),
  );
}

/**
 * CR 603.7: the delayed triggered abilities the events trigger. Each one triggers once, the first time its
 * trigger event happens after it was created (the state is the one after the events, and an ability is
 * created as a spell resolves, after the events it could have seen), and then it is gone. It is the ability
 * of the spell that created it, not of an object, so `source` is only what it refers to (CR 603.7c, 603.7e);
 * its `abilityIndex` is -1, since it is not among any object's abilities.
 */
function findDelayedTriggers(
  state: GameState,
  events: readonly GameEvent[],
): { readonly found: PendingTrigger[]; readonly remaining: readonly DelayedTrigger[] } {
  if (state.delayedTriggers.length === 0 || !events.some(isRelevant)) {
    return { found: [], remaining: state.delayedTriggers };
  }
  const found: PendingTrigger[] = [];
  const remaining: DelayedTrigger[] = [];
  for (const delayed of state.delayedTriggers) {
    const candidate: Candidate = {
      id: delayed.source,
      controller: delayed.controller,
      attachedTo: null,
      triggered: [],
    };
    const trigger = delayed.ability.trigger;
    // CR 603.7, 603.2c (Forth Eorlingas!): a delayed ability of the one-or-more kind is found as the batch triggers of a permanent are, once for each player damaged in one run of events.
    if (trigger.kind === 'combatDamageBatch') {
      found.push(
        ...batchTriggers(state, events, [delayed.source], () => ({
          ...candidate,
          triggered: [{ index: -1, ability: delayed.ability }],
        })),
      );
      remaining.push(delayed);
      continue;
    }
    // `delayedCopy`: the ability may wait for any of several events; the first one that happens is the one.
    const matched = [trigger, ...(delayed.also ?? [])]
      .flatMap((each) =>
        events.flatMap((event) =>
          occurrences(state, each, event, null)
            .filter(
              (occ) =>
                (delayed.watched === undefined || occ.subject === delayed.watched) &&
                // CR 603.7 (The Eternal Wanderer): "at the beginning of that player's next end step": only a step of the turn of the card's owner.
                (delayed.turnOf === undefined || state.turn.activeSeat === delayed.turnOf) &&
                // CR 603.7c (Nuka-Nuke Launcher): "whenever they cast a spell": only a spell the player the ability was made for casts.
                (delayed.castBy === undefined || occ.seat === delayed.castBy) &&
                // Issue 144: "deals combat damage to that player this turn": only damage dealt to the player the ability was made for.
                (delayed.damagedPlayer === undefined ||
                  (occ.damaged?.kind === 'player' && occ.damaged.seat === delayed.damagedPlayer)) &&
                // Issue 159: "When you cast it this turn": only a spell cast from that card.
                (delayed.watchedCard === undefined ||
                  (occ.subject !== null &&
                    state.objects[occ.subject]?.card === delayed.watchedCard)) &&
                // CR 603.7 (Ray of Command): "When you lose control of the creature": the object watched passed from the controller of the ability, who is not the object's own ability.
                (each.kind === 'losesControlOfThis'
                  ? occ.seat === delayed.controller
                  : matches(state, each, occ, candidate)) &&
                delayedConditionsHold(state, delayed, occ),
            )
            .map((occ) => ({ occ, index: events.indexOf(event) })),
        ),
      )
      .sort((a, b) => a.index - b.index)
      .map(({ occ }) => occ);
    if (matched.length === 0) {
      remaining.push(delayed);
      continue;
    }
    for (const occurrence of delayed.repeat === true && delayed.oncePerEvents !== true
      ? matched
      : matched.slice(0, 1)) {
      found.push({
        source: delayed.source,
        controller: delayed.controller,
        abilityIndex: -1,
        ability: delayed.ability,
        // D-149: a delayed trigger may name its own subject (the card exiled "until this leaves the battlefield").
        subject: delayed.subject ?? occurrence.subject,
        // D-217: the player a delayed effect is about, fixed as it was created, or the one the event is about.
        ...(delayed.player !== undefined
          ? { player: delayed.player }
          : eventPlayer(delayed.ability, occurrence)),
        ...(occurrence.damage === undefined ? {} : { damage: occurrence.damage }),
        // CR 508.1b (Okoye): "attacks the monarch": the player the creature attacked, for the test the ability checks again as it resolves and for "that player".
        ...(occurrence.attacked === undefined ? {} : { attacked: occurrence.attacked }),
        // CR 603.7c: what the effects before it made, for `moved` in its effect.
        ...(delayed.movedBefore === undefined ? {} : { movedBefore: delayed.movedBefore }),
      });
    }
    if (delayed.repeat === true) remaining.push(delayed);
  }
  return { found, remaining };
}

/**
 * "This ability triggers only once each turn" (CR 603.2, D-149): of the triggers found, drops those of an ability with `oncePerTurn` that
 * has triggered this turn already (or earlier in this very batch) and records the ones that go on. Both limits name the ability by its fingerprint
 * (`abilityKey`), not its place in the list of abilities, which moves when an ability before it is lost (CR 613.1f; CR 602.5b by analogy).
 */
function limitOncePerTurn(
  state: GameState,
  found: readonly PendingTrigger[],
): { readonly found: PendingTrigger[]; readonly state: GameState } {
  // CR 603.2h (D-256): "Do this only once each turn": the ability triggers only if its controller has not yet taken the action this turn.
  // The action is recorded as the ability resolves (`recordActionTaken`), not as it triggers.
  const afterAction = found.filter(
    (t) =>
      t.ability.doOnlyOnceEachTurn !== true ||
      t.source === null ||
      !state.turnLog.actionTaken.some(
        (a) =>
          a.object === t.source && a.seat === t.controller && a.ability === abilityKey(t.ability),
      ),
  );
  if (!afterAction.some((t) => t.ability.oncePerTurn === true)) {
    return { found: afterAction, state };
  }
  const seen = [...state.turnLog.triggered];
  const kept: PendingTrigger[] = [];
  for (const t of afterAction) {
    if (t.ability.oncePerTurn === true && t.source !== null) {
      const source = t.source;
      // CR 603.2: "A or B, once each turn" is one ability, whichever of its events is read.
      const ability =
        t.ability.sharedOnce === true
          ? abilityKey({
              ...t.ability,
              trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
            })
          : abilityKey(t.ability);
      if (seen.some((s) => s.object === source && s.ability === ability)) continue;
      seen.push({ object: source, ability });
    }
    kept.push(t);
  }
  return { found: kept, state: { ...state, turnLog: { ...state.turnLog, triggered: seen } } };
}

/**
 * Danny Pink (CR 122.6, 603.2): "for the first time each turn" keeps the trigger of a permanent that had no counter put on it before these events (`recorded`, before they are logged),
 * once for that permanent however many kinds were put at once.
 */
function firstCountersOnly(
  recorded: GameState,
  found: readonly PendingTrigger[],
): readonly PendingTrigger[] {
  const first = (t: PendingTrigger): boolean =>
    t.ability.trigger.kind === 'countersAdded' && t.ability.trigger.firstTimeEachTurn === true;
  if (!found.some(first)) return found;
  const seen = new Set<string>();
  return found.filter((t) => {
    if (!first(t)) return true;
    const object = t.subject;
    if (object === null) return false;
    if ((recorded.turnLog.countersPutOn ?? []).some((e) => e.object === object)) return false;
    const key = `${t.source} ${abilityKey(t.ability)} ${object}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * CR 122.6 (Lasting Tarfire: "if you put a counter on a creature this turn"): records, in the turn log, every counter a player put on a permanent in these events, with the card
 * types the permanent has as it got them. A counter no player put (`counterAdded` with no `by`) and a permanent that is gone are not recorded.
 */
function recordCountersPut(state: GameState, events: readonly GameEvent[]): GameState {
  // CR 122.6 (Wakka): every counter put on a permanent, by anyone or by no player, for "if a counter was put on this creature this turn".
  const putOn = events.flatMap((e) =>
    e.kind === 'counterAdded' && e.count >= 1 && state.objects[e.object]?.zone === 'battlefield'
      ? [{ object: e.object, counter: e.counter, ...(e.by === undefined ? {} : { by: e.by }) }]
      : [],
  );
  const logged: GameState =
    putOn.length === 0
      ? state
      : {
          ...state,
          turnLog: {
            ...state.turnLog,
            countersPutOn: [...(state.turnLog.countersPutOn ?? []), ...putOn],
          },
        };
  const put = events.flatMap((e) => {
    if (e.kind !== 'counterAdded' || e.by === undefined || e.count < 1) return [];
    const obj = state.objects[e.object];
    if (obj === undefined || obj.zone !== 'battlefield') return [];
    return [{ seat: e.by, counter: e.counter, types: [...derive(state, obj).types] }];
  });
  if (put.length === 0) return logged;
  return {
    ...logged,
    turnLog: { ...logged.turnLog, countersPut: [...(logged.turnLog.countersPut ?? []), ...put] },
  };
}

/**
 * CR 701.26a (Captain America, Living Legend: "if it's the first time that creature has become tapped this turn"): records, in the turn log, every permanent that became tapped in these
 * events, each once, by the id it has (CR 400.7). Called after the triggers of the events are found, so a trigger that reads the log sees only the taps before them. Absent until one was
 * tapped, so the state of a game where none was is as it was.
 */
function recordTapped(state: GameState, events: readonly GameEvent[]): GameState {
  const seen = state.turnLog.tapped ?? [];
  const added = events.flatMap((e) =>
    e.kind === 'tapped' && !seen.includes(e.object) ? [e.object] : [],
  );
  if (added.length === 0) return state;
  return {
    ...state,
    // In the order of the ids, not of the taps: the same permanents tapped in another order (paying for a spell by hand or automatically) is the same state.
    turnLog: {
      ...state.turnLog,
      tapped: [...seen, ...new Set(added)].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))),
    },
  };
}

/** Adds the triggers the events cause to the pending list (CR 603.2, 603.3). */
export function collectTriggers(recorded: GameState, events: readonly GameEvent[]): GameState {
  const input = recordCountersPut(recorded, events);
  const limited = limitOncePerTurn(input, firstCountersOnly(recorded, findTriggers(input, events)));
  // CR 702.179d: the inherent speed ability, which belongs to no object; its once-each-turn count is in the turn log.
  const speeding = findSpeedTriggers(recordTapped(limited.state, events), events);
  const state = speeding.state;
  const speed = speeding.found;
  // D-220 (CR 603.2d): "If a triggered ability of ... triggers, that ability triggers an additional time."
  const own = [...withDoubledTriggers(state, limited.found, events)];
  const delayed = findDelayedTriggers(state, events);
  // CR 725.2 (D-127): the monarch's two inherent abilities, which belong to no object.
  const monarch = [
    ...findMonarchTriggers(state, events),
    // CR 726.2 (the initiative) and CR 309.4c (the room abilities of a dungeon): inherent abilities too.
    ...findInitiativeTriggers(state, events),
    ...findDungeonTriggers(state, events),
    // CR 728.1, 122.1i: the inherent ability of rad counters, at the beginning of the precombat main phase of a player who has some.
    ...findRadTriggers(state, events),
  ];
  // CR 701.54c (D-196): the abilities of the Ring, which belong to no object either.
  const ring = findRingTriggers(state, events);
  // CR 702.62a, 702.35a (D-128): the abilities of Suspend and Madness that work from exile.
  const later = findLaterTriggers(state, events);
  // CR 603.8 (D-139): state triggers, found from the state as it is after these events, once each time their condition becomes
  // true (not while the same ability waits or is on the stack).
  const stateful =
    events.length === 0
      ? []
      : findStateTriggers(state, [...own, ...delayed.found, ...monarch, ...ring, ...later]);
  if (
    own.length === 0 &&
    delayed.found.length === 0 &&
    monarch.length === 0 &&
    ring.length === 0 &&
    speed.length === 0 &&
    later.length === 0 &&
    stateful.length === 0
  ) {
    return state;
  }
  return {
    ...state,
    pendingTriggers: [
      ...state.pendingTriggers,
      ...own,
      ...delayed.found,
      ...monarch,
      ...ring,
      ...speed,
      ...later,
      ...stateful,
    ],
    delayedTriggers: delayed.remaining,
  };
}
