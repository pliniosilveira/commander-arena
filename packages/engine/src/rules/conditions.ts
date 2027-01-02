/**
 * Evaluating a `Condition` (see ast/types.ts) against the game as it is now. A condition is read
 * by the player who controls the thing that asks, so "you control" means that player's permanents.
 */
import type { Condition } from '../ast/types';
import { isPermanentType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { getObject, getSeat, objectsInZone, opponentsOf } from '../state/ops';
import type { ChosenTarget, CoinTally, GameState, ThisWayCounts } from '../state/types';
import { activationCount, resolutionCount } from './action-taken';
import { amountOf, playerStatOf, statOf, thisWayCount } from './amounts';
import {
  attachedControlledByAnother,
  attachedIsAttacking,
  attackingAloneHolds,
  blockingOrBlockedByHolds,
} from './blocked-by';
import { castInOwnMainPhase } from './cast-phase';
import { chosenOf } from './chosen';
import {
  aPlayerCardsInHandHolds,
  cardsInGraveyardHolds,
  cardsInLibraryHolds,
  combatDamagedByHolds,
  controlsCommander,
  enteredThisTurnHolds,
  lifeBelowHalfStartingHolds,
  lifeGainedThisTurnHolds,
  lifeTotalHolds,
  playerDealtDamageHolds,
  sacrificedThisTurnHolds,
  spellsCastThisTurnHolds,
  youLostLifeThisTurnHolds,
} from './condition-reads';
import { controlledSince, controllerOf } from './control';
import { defendingPlayerOfAbility } from './defending';
import { derive } from './derive';
import { designationHolders, hasMaxSpeed, monarchAsTurnBegan } from './designations';
import { destroyedThisTurnHolds } from './destroy-log';
import { opponentHandSizeHolds } from './hand-size';
import { kickedWith } from './kicks';
import { manaSpentOf } from './mana-spent';
import { manaValueOfCost } from './mana-value';
import { ownsAndControlsNamedHolds } from './meld-condition';
import { partnerOf } from './pairing';
import { isRingBearerOf, ringBearerOf, ringLevel } from './ring-bearer';
import { secretChoiceOf } from './secret-choice';
import { matchesFilter, resolveObjects, resolvePlayers, sameTarget, targetsRead } from './select';
import { soulbondReadyHolds } from './soulbond';
import { objectOrLki } from './source-info';
import {
  defendingPlayerControlsAtLeastHolds,
  defendingPlayerHasMostCreatures,
} from './static-conditions';
import { TIME_COUNTER } from './time-counter';

/** CR 702.105a (D-151): `source` is attacking a player with the most life or tied for the most among the players still in the game. */
/** A prime number: a whole number of 2 or more with no divisor but 1 and itself (`amountIsPrime`); 0, 1 and negative numbers are not. */
function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

function attackingMostLife(state: GameState, source: ObjectId | null): boolean {
  if (source === null) return false;
  const entry = state.combat?.attackers.find((a) => a.object === source);
  if (entry === undefined || entry.target.kind !== 'player') return false;
  const target = getSeat(state, entry.target.seat);
  if (target.hasLost) return false;
  return state.seats.every((s) => s.hasLost || s.life <= target.life);
}

/** D-151 (Pack tactics): the total power of the creatures `seat` has attacking, as the layers make it (CR 613). */
function attackersTotalPower(state: GameState, seat: SeatId): number {
  let total = 0;
  for (const a of state.combat?.attackers ?? []) {
    const obj = state.objects[a.object];
    if (obj === undefined || obj.zone !== 'battlefield' || controllerOf(state, obj) !== seat)
      continue;
    total += derive(state, obj).power ?? 0;
  }
  return total;
}

export interface ConditionContext {
  /** Whose "you": the controller of the permanent that is entering (CR 614.12). */
  readonly controller: SeatId;
  /** The permanents remembered under each choice of this resolution (`chosenAtLeast`). */
  readonly chosenObjects?: Readonly<Record<string, readonly ObjectId[]>>;
  /** The card names chosen as the effect resolves (CR 201.4, 608.2d), for a filter's `chosenName` in `objectMatches` (Predict). */
  readonly chosenCardNames?: readonly { readonly seat: SeatId; readonly name: string }[];
  /**
   * The permanent the condition belongs to, which "other" leaves out and `kicked` reads; for a
   * spell's own effect, the spell on the stack. Null when there is none.
   */
  readonly source: ObjectId | null;
  /**
   * The object whose event caused the triggered ability this condition belongs to (`subjectGreaterPt`,
   * D-120): the creature that entered. Absent where there is none, which fails that condition closed.
   */
  readonly triggerSubject?: ObjectId;
  /** The player the event of the trigger is about (`triggerPlayerHasMore`): the active player of a step trigger, the player who drew, who cast, ... */
  readonly triggerPlayer?: SeatId;
  /** The player a `choosePlayer` of this resolution chose, for an `amountIs` of `chosenPlayerLead` (Slithermuse). */
  readonly chosenPlayer?: SeatId;
  /**
   * What the resolving effect knows (D-135), for `objectMatches` and `didPrevious`: the targets still legal, what the earlier
   * move effect produced (`moved`) and how much the instructions since the last `may` effect did (`performed`). Absent
   * outside a resolving `conditional` effect, where those conditions are refused by `validateCard`.
   */
  readonly targets?: readonly ChosenTarget[];
  readonly moved?: readonly ObjectId[];
  /** The matching creatures of an `attackBatch` trigger, for an `attackersTotalPower` bound (Vulpine Harvester; CR 508.1). */
  readonly triggerAttackers?: readonly ObjectId[];
  /** The permanents sacrificed to pay the cost of the activated ability that is resolving, for `sacrificedAsCost` (D-584, CR 602.2b). Absent for any other spell or ability. */
  readonly costSacrificed?: readonly ObjectId[];
  /** The cards discarded to pay the cost of the activated ability that is resolving, for `discardedAsCostMatches` (CR 602.2b, 701.9a). Absent for any other spell or ability. */
  readonly costDiscarded?: readonly ObjectId[];
  /** The permanents returned to their owners' hands to pay the cost of the activated ability that is resolving, for `returnedAsCostMatches` (CR 602.2b). Absent for any other spell or ability. */
  readonly costReturned?: readonly ObjectId[];
  readonly performed?: number;
  /** The result of the latest die the resolution rolled, for `dieResult` (D-271). Absent where none was rolled, which fails that condition closed. */
  readonly dieResult?: number;
  /** The results of the dice the resolution rolled together, for `diceResultCount` (CR 706.1). Absent where none were rolled: the condition fails closed. */
  readonly diceResults?: readonly number[];
  /** The damage that caused the trigger of this resolution, for `dieResultAbove` ("the damage dealt", D-133). */
  readonly triggerDamage?: number;
  /** Whether the controller won the latest clash of the resolution, for `clashWon` (CR 701.30d). Absent where none happened, which fails that condition closed. */
  readonly clashWon?: boolean;
  /** Whether the controller won the latest coin flip of the resolution, for `coinFlipWon` (CR 705.2). Absent where none was flipped, which fails that condition closed. */
  readonly coinFlipWon?: boolean;
  /** The coin flips of the resolution so far, for `coinFlipsAllWon` (CR 705.2). Absent where none was flipped, which fails that condition closed. */
  readonly coinTally?: CoinTally;
  /** The tally of the latest vote of the resolution (CR 701.38a), for `voteMost` and `voteTied`: the votes for each option, an option nobody chose left out. Absent where no vote finished, which fails those conditions closed. */
  readonly votes?: Readonly<Record<string, number>>;
  /** What the earlier instructions of this resolution did, for `thisWayAtLeast` (D-210). */
  readonly thisWay?: ThisWayCounts;
  /** For `spellCouldTarget` (CR 603.4, 707.10e): reads whether the spell the trigger is about could be aimed at a permanent the condition names. Given by the code that checks an intervening "if" of a trigger about a cast spell. */
  readonly spellCouldTarget?: (
    condition: Extract<Condition, { kind: 'spellCouldTarget' }>,
  ) => boolean;
  /** For `attackersAttackedYou` (D-149): the players the creatures of the trigger's attack event were declared as attacking. */
  readonly triggerAttacked?: readonly SeatId[];
  /** For `attackersAtYouAtLeast` (D-643): who each creature of the trigger's attack event was declared attacking (a player, or the controller of a planeswalker). */
  readonly triggerAttackedAt?: readonly SeatId[];
  /** For `damagedDealtExcessThisTurn` (CR 120.10): the creature the combat damage of the trigger was dealt to. Absent fails the condition closed. */
  readonly triggerDamagedObject?: ObjectId;
  /**
   * Whether to assume a target the spell has not chosen yet could satisfy `spellTargets` (D-207): the question "may this spell be cast at all?" asks it before any
   * target is chosen, so a reduction that depends on the target is counted; the cost as it is paid is determined after the targets, without this.
   */
  readonly spellTargetsMayHold?: boolean;
  /** The targets `spellTargets` takes a spell with none chosen yet to have (`SelectContext.spellTargetsAssumed`). */
  readonly spellTargetsAssumed?: readonly ChosenTarget[];
}

/**
 * The power and toughness of an object as it is now, or as it last was if it has left (CR 113.7a); null
 * for an object that is not known or has none (a noncreature permanent, CR 208.3).
 */
function ptNow(
  state: GameState,
  id: ObjectId,
): { readonly power: number; readonly toughness: number } | null {
  const live = state.objects[id];
  const d = live === undefined ? undefined : derive(state, live);
  const power = d === undefined ? state.lki[id]?.power : d.power;
  const toughness = d === undefined ? state.lki[id]?.toughness : d.toughness;
  return power === null || power === undefined || toughness === null || toughness === undefined
    ? null
    : { power, toughness };
}

export function evaluateCondition(
  state: GameState,
  condition: Condition,
  ctx: ConditionContext,
): boolean {
  switch (condition.kind) {
    case 'chosenAtLeast':
      return (ctx.chosenObjects?.[condition.id]?.length ?? 0) >= condition.count;
    case 'controlsAtLeast': {
      // "You control" counts the controller's permanents on the battlefield; a permanent that is
      // still entering is not on the battlefield, so it never counts itself (CR 614.12).
      const filter = {
        ...condition.filter,
        zone: 'battlefield' as const,
        controller: 'you' as const,
      };
      let count = 0;
      for (const id of objectsInZone(state, 'battlefield')) {
        if (matchesFilter(state, getObject(state, id), filter, ctx)) count += 1;
      }
      return count >= condition.count;
    }
    case 'thisPowerParity': {
      // CR 107.1, 208.1 (integers, a power may be below zero): the power of the permanent the condition belongs to, as it is now (or as it last was, CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const power = source === null ? undefined : derive(state, source).power;
      if (typeof power !== 'number') return false;
      return (Math.abs(power) % 2 === 0) === (condition.parity === 'even');
    }
    case 'opponentsAtLeast':
      return opponentsOf(state, ctx.controller).length >= condition.count;
    case 'playersLostAtLeast':
      // CR 104.3, 800.4a: every player who has lost the game counts, the controller included.
      return state.seats.filter((seat) => seat.hasLost).length >= condition.count;
    case 'opponentPoisonAtLeast':
      return state.seats.some(
        (seat) => seat.id !== ctx.controller && !seat.hasLost && seat.poison >= condition.count,
      );
    case 'opponentCardsInHand':
      // CR 402.1, 102.2: some opponent's hand, each counted on its own.
      return opponentHandSizeHolds(state, ctx.controller, condition.compare);
    case 'kicked': {
      // CR 702.33d: a spell that is resolving carries the fact on the stack; a permanent that
      // entered from a kicked spell keeps it (`GameObject.kicked`). Once either has left, its
      // last-known information says (CR 113.7a), which also covers a replacement as it enters.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      if (source === null || (source.stack?.kicked !== true && source.kicked !== true))
        return false;
      if (condition.withKicker === undefined) return true;
      // CR 702.33f: "kicked with its [A] kicker": the kicker cost of the face's "Kicker [A] and/or [B]" with that mana was one of the ones paid.
      return kickedWith(state, source, condition.withKicker);
    }
    case 'xAtLeast': {
      // CR 107.3a, 608.2c (issue 233): the X announced for the spell as it resolves, or from its last-known information once it has left.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      // CR 107.3m: in "When this creature enters, ... If X is 5 or more" the X is the one of the spell the permanent came from, which the permanent remembers (`castX`).
      return source !== null && (source.stack?.x ?? source.castX ?? 0) >= condition.value;
    }
    case 'castInOwnMainPhase': {
      // CR 601.2, 505.1 (issue 244): "If you cast this spell during your main phase"; read from the spell, or from its last-known information once it has left.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && castInOwnMainPhase(state, source);
    }
    case 'replicated': {
      // CR 702.56a (D-129): "if a replicate cost was paid for it": the spell carries the count on the stack, or its
      // last-known information does once it has left (CR 113.7a), as the trigger resolves after the spell was countered.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && (source.stack?.replicated ?? 0) > 0;
    }
    case 'casualtyPaid': {
      // CR 702.153a, 603.4 (Casualty): "if a casualty cost was paid for it": the spell carries the count on the stack, or its last-known information does once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (source?.stack?.casualty ?? 0) > 0;
    }
    case 'conspirePaid': {
      // CR 702.78a, 603.4 (Conspire): "if its conspire cost was paid": the spell carries the count on the stack, or its last-known information does once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (source?.stack?.conspired ?? 0) > 0;
    }
    case 'offspringPaid': {
      // CR 702.175a, 603.4: the spell carries the fact on the stack and the permanent it became keeps it (`GameObject.offspringPaid`); once either has left, its last-known
      // information says (CR 113.7a), so the token is still made when the creature left before the trigger resolved.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (
        source !== null && (source.stack?.offspringPaid === true || source.offspringPaid === true)
      );
    }
    case 'additionalCostPaid': {
      // CR 118.8, 701.68a: "if this spell's additional cost was paid" (the optional blight or waterbend): the spell carries the fact on the stack, or its last-known information does once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (
        source?.stack?.blighted === true ||
        source?.stack?.waterbent === true ||
        source?.stack?.evidenced === true ||
        // CR 702.166b: "if this spell was bargained".
        source?.stack?.bargained === true ||
        // CR 701.4 (Dispelling Exhale): "if a Dragon was beheld", the optional behold of the spell's additional cost.
        source?.stack?.beheld === true
      );
    }
    case 'revealedOrControlledAsCast': {
      // CR 603.4, 113.7a (Orator of Ojutai): the reveal of the optional cost or the permanent controlled as it became cast, on the spell or the permanent it became.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (
        source !== null &&
        (source.stack?.beheld === true ||
          source.stack?.controlledAsCast === true ||
          source.revealedOrControlled === true)
      );
    }
    case 'sacrificedAsCost': {
      // CR 118.8, 603.4 (D-491): "if you sacrificed one or more creatures to cast it": the spell carries the sacrificed permanents on the stack, or its last-known information
      // does once it has left (CR 113.7a). D-584 (CR 602.2b): an activated ability reads what its own cost sacrificed from its resolution.
      if (ctx.costSacrificed !== undefined) return ctx.costSacrificed.length > 0;
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (source?.stack?.sacrificedAsCost?.length ?? 0) > 0;
    }
    case 'castForAlternative': {
      // CR 118.9, 608.2c (Baleful Mastery): "If the {1}{B} cost was paid": the spell carries the alternative cost on the stack (a copy of it too); last-known information says once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      // CR 702.76a (Prowl), 702.35a (Madness): a permanent that came from such a spell remembers it (`GameObject.alt`), for "When this creature enters, if its prowl cost was paid".
      return (
        source !== null &&
        (source.stack?.alt === condition.alternative ||
          ((condition.alternative === 'prowl' || condition.alternative === 'madness') &&
            source.alt === condition.alternative))
      );
    }
    case 'foretold': {
      // CR 702.143a (Foretell): a spell cast for its foretell cost carries the alternative cost on the stack; last-known information says once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && source.stack?.alt === 'foretell';
    }
    case 'emergeCostPaid': {
      // CR 702.119a, 608.2h: the permanent (or the resolving spell) remembers the toughness sacrificed for its emerge cost; last-known information once it has left (CR 113.7a).
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (source?.emergeToughness ?? source?.stack?.emergeToughness) !== undefined;
    }
    case 'manaColorSpent': {
      // CR 601.2h, 400.7d (Patagia Viper): mana of the color was spent on the spell the source is (on the stack) or the permanent came from; last-known information once it has left
      // (CR 113.7a). A permanent that was not cast remembers no mana, so the condition does not hold for it.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const colors = source?.stack?.manaSpent?.colors ?? source?.castManaColors ?? [];
      return colors.includes(condition.color);
    }
    case 'colorManaSpentAtLeast': {
      // CR 106.1, 601.2h, 400.7d (Adamant): the mana of the color spent on the spell the source is (on the stack) or the permanent came from; last-known information once it has left
      // (CR 113.7a). A permanent that was not cast remembers no mana, so the condition does not hold for it.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const spent = source?.stack?.manaSpent?.byColor ?? source?.castManaByColor;
      return (spent?.[condition.color] ?? 0) >= condition.count;
    }
    case 'escaped': {
      // CR 702.138b: a spell that is resolving was cast from a graveyard with an escape ability (the fact is on
      // the stack), and a permanent that came from such a spell remembers it (`GameObject.alt`); last-known
      // information says once it has left (CR 113.7a), which also covers a replacement as it enters.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && (source.stack?.alt === 'escape' || source.alt === 'escape');
    }
    case 'cameUnderControlSinceLastUpkeep': {
      // CR 702.30a (Echo, D-127): "if this permanent came under your control since the beginning of your last
      // upkeep". `controlledSince` is when it came under its current controller's control (CR 302.6, set as
      // a permanent enters), and the controller's previous turn began right before its upkeep (CR 502.4). One that
      // is not on the battlefield under that player's control any more (it left or was exchanged for another
      // object, CR 400.7) fails the check, so the ability is removed as it resolves (CR 603.4).
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      if (source?.zone !== 'battlefield' || controllerOf(state, source) !== ctx.controller)
        return false;
      return (
        controlledSince(state, source) > getSeat(state, ctx.controller).previousTurnStartTimestamp
      );
    }
    case 'sourceHasCounter': {
      // CR 603.10a, 113.7a: "if it had no -1/-1 counters on it" reads the permanent as it last existed
      // once it has left (Persist, Undying), as it is now while it is still on the battlefield.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (
        source !== null && (source.counters[condition.counter] ?? 0) >= (condition.atLeast ?? 1)
      );
    }
    case 'sourceHasAnyCounter': {
      // CR 603.10a, 113.7a, 122.1 (Unstoppable Slasher): "if it had no counters on it" reads the permanent as it last existed once it has left.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && Object.values(source.counters).some((n) => n > 0);
    }
    case 'subjectGreaterPt': {
      // CR 702.100a, 702.100c: that creature's power is greater and/or its toughness is greater than the
      // source's; a source with no power or toughness is not exceeded by anything.
      if (ctx.source === null || ctx.triggerSubject === undefined) return false;
      const subject = ptNow(state, ctx.triggerSubject);
      const source = ptNow(state, ctx.source);
      if (subject === null || source === null) return false;
      // Federation Fleet group D: "if it has greater power than ~" compares the power alone.
      if (condition.onlyPower === true) return subject.power > source.power;
      return subject.power > source.power || subject.toughness > source.toughness;
    }
    case 'controlCommander':
      // CR 903.3d: "controlling a commander" is a permanent on the battlefield that is a commander
      // (a card designated as one, CR 903.3: a token, or a permanent copying a commander, is not).
      return controlsCommander(state, ctx.controller, condition);
    case 'lifeBelowHalfStarting':
      // CR 119.1, 903.7: some opponent's life total (or the controller's) is less than half the starting life total.
      return lifeBelowHalfStartingHolds(state, ctx.controller, condition);
    case 'lifeTotal':
      // D-133, CR 119.1: the controller's life total, or its difference from the starting life total.
      return lifeTotalHolds(state, ctx.controller, condition);
    case 'thisMatches': {
      // D-133: the permanent the condition belongs to, as it is now or as it last was (CR 113.7a), against the filter.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (
        source !== null &&
        matchesFilter(
          state,
          source,
          { ...condition.filter, zone: source.zone },
          {
            controller: ctx.controller,
            source: ctx.source,
          },
        )
      );
    }
    case 'abilityActivatedTimes':
      // Dragon Whelp (CR 602.2, 608.2c): the activations of this ability by this permanent this turn (`TurnLog.activated.counted`).
      return state.resolution === null
        ? false
        : activationCount(state, state.resolution.object) >= condition.atLeast;
    case 'abilityResolvedTimes':
      // CR 608.2c (Galadriel group 1): how often this triggered ability has begun to resolve this turn, this resolution included (`TurnLog.resolved`).
      return state.resolution === null
        ? false
        : resolutionCount(state, state.resolution.object) === condition.times;
    case 'ringBearerChosen':
      // CR 701.54a, 701.54d (Galadriel group 1): the creature the tempting chose is the subject of the trigger's event (none when there was no creature to choose).
      return (
        ctx.triggerSubject !== undefined &&
        (condition.other !== true || ctx.triggerSubject !== ctx.source)
      );
    case 'thisWayAtLeast':
      // D-210 (CR 608.2c): "if a creature card was discarded this way": what the effects before this one did.
      return thisWayCount(state, ctx.thisWay, condition.what) >= condition.count;
    case 'youDiscardedGreatestThisWay': {
      // CR 202.3, 608.2c, 701.9 (Cait, Cage Brawler): the greatest mana value the controller discarded is the greatest among the cards the discards of this resolution discarded.
      const greatest = ctx.thisWay?.discardedGreatest;
      return (
        greatest !== undefined && ctx.thisWay?.discardedGreatestBy?.[ctx.controller] === greatest
      );
    }
    case 'didPrevious':
      // CR 603.12, 608.2c (D-135; Learn, CR 701.48a, reads the same way): "if you do": the nearest `may` effect before this was accepted and did something.
      return (ctx.performed ?? 0) > 0;
    case 'allTargetsLegal': {
      // CR 608.2b (Goblin Welder): every target chosen for the resolving spell or ability is among the targets still legal as it resolves.
      const resolution = state.resolution;
      if (resolution == null) return false;
      const chosen = state.objects[resolution.object]?.stack?.chosenTargets ?? [];
      return chosen.every((c) => resolution.legalTargets.some((l) => sameTarget(c, l)));
    }
    case 'movedAtLeast':
      // CR 608.2c (Mysterious Stranger): "If two or more cards are exiled this way": the objects the earlier instruction moved.
      return (ctx.moved ?? []).length >= condition.count;
    case 'movedTotalManaValue': {
      // CR 202.3, 608.2c (D-661): the mana values of the cards the earlier effects of this resolution moved, added up (a card gone from where it was counts 0).
      const total = (ctx.moved ?? []).reduce((sum, id) => {
        return sum + (statOf(state, id, 'manaValue') ?? 0);
      }, 0);
      if (condition.compare.cmp === 'atLeast') return total >= condition.compare.value;
      if (condition.compare.cmp === 'atMost') return total <= condition.compare.value;
      return total === condition.compare.value;
    }
    case 'powerAtMostAmount': {
      // CR 208.1, 608.2c (Titan's Presence): the power of the object the reference names, as it is now, against a state amount read now (the spell's own, `revealedCard`).
      const [id] = resolveObjects(
        state,
        condition.of,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.moved === undefined ? {} : { moved: ctx.moved }),
          ...(ctx.triggerSubject === undefined ? {} : { triggerSubject: ctx.triggerSubject }),
        },
        ctx.targets ?? [],
      );
      if (id === undefined) return false;
      const power = statOf(state, id, 'power');
      if (power === null) return false;
      return (
        power <=
        amountOf(state, condition.amount, { controller: ctx.controller, source: ctx.source }, [])
      );
    }
    case 'manaValueAtLeastAmount':
    case 'manaValueAtMostAmount': {
      // CR 202.3, 608.2c, 608.2h (Meren of Clan Nel Toth): the mana value of the object the reference names (an {X} is 0 off the stack, CR 202.3e) against a state amount read now.
      const [id] = resolveObjects(
        state,
        condition.of,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.moved === undefined ? {} : { moved: ctx.moved }),
          ...(ctx.triggerSubject === undefined ? {} : { triggerSubject: ctx.triggerSubject }),
        },
        ctx.targets ?? [],
      );
      if (id === undefined) return false;
      // CR 608.2h: an object that has since moved (the card exiled earlier in this resolution) is read as it last was.
      const last = state.lki[id];
      const value =
        state.objects[id] === undefined && last !== undefined
          ? manaValueOfCost(last.characteristics.manaCost, last.object)
          : statOf(state, id, 'manaValue');
      if (value === null || value === undefined) return false;
      const limit = amountOf(
        state,
        condition.amount,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.triggerAttackers === undefined ? {} : { triggerAttackers: ctx.triggerAttackers }),
        },
        [],
      );
      return condition.kind === 'manaValueAtLeastAmount' ? value >= limit : value <= limit;
    }
    case 'movedShareAllCardTypes': {
      // CR 205.2a, 608.2c (Demonic Covenant): two of the cards an earlier instruction moved have exactly the same card types, as they are (or last were).
      const seen = new Set<string>();
      for (const id of ctx.moved ?? []) {
        const card = objectOrLki(state, id);
        if (card === null) continue;
        const key = [...derive(state, card).types].sort().join(',');
        if (seen.has(key)) return true;
        seen.add(key);
      }
      return false;
    }
    case 'movedShareColorNonland': {
      // CR 105.1, 608.2c (Sphinx's Tutelage): two of the nonland cards an earlier instruction moved have a color in common, as they are (or last were). A colorless card has none.
      const seen = new Set<string>();
      for (const id of ctx.moved ?? []) {
        const card = objectOrLki(state, id);
        if (card === null) continue;
        const view = derive(state, card);
        if (view.types.includes('land')) continue;
        for (const color of view.colors) {
          if (seen.has(color)) return true;
        }
        for (const color of view.colors) seen.add(color);
      }
      return false;
    }
    case 'spellCouldTarget':
      // CR 603.4, 707.10e (Exterminator Magmarch): the callers that read an intervening "if" of a cast trigger give the check (`spellCouldTargetCheck`, `rules/copy-candidates.ts`): the legality
      // of a target is read with the code of casting, which reads conditions itself. Anywhere else the condition is not true.
      return ctx.spellCouldTarget?.(condition) ?? false;
    case 'objectMatches': {
      // D-135, CR 113.7a, 608.2h: the object the reference names, as it is or as it last was (a card an earlier instruction
      // moved is read as it was when it left), against the filter in whatever zone it was in.
      const ids = resolveObjects(
        state,
        condition.of,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.moved === undefined ? {} : { moved: ctx.moved }),
          ...(ctx.triggerSubject === undefined ? {} : { triggerSubject: ctx.triggerSubject }),
        },
        ctx.targets ?? [],
      );
      // Issue 159: "If at least one Zombie card is milled this way": any of the objects the instruction before it moved; otherwise the first.
      const candidates = condition.any === true ? ids : ids.slice(0, 1);
      // CR 113.7a (Stalking Leonin): "if it's controlled by the chosen player" reads the player the source chose secretly, as the source is or as it last was.
      const secret =
        condition.filter.controller === 'chosenPlayer'
          ? secretChoiceOf(state, ctx.source)
          : undefined;
      // "Another Desert was returned" (CR 400.7): the card that moved is not the source's own, which is a new object in the hand.
      const ownCard =
        condition.notSourceCard === true && ctx.source !== null
          ? (objectOrLki(state, ctx.source)?.card ?? null)
          : null;
      return candidates.some((id) => {
        const named = objectOrLki(state, id);
        return (
          named !== null &&
          (ownCard === null || named.card !== ownCard) &&
          // D-412: "If you put a Town card into your hand this way": the card is in the hand it was put into.
          (condition.inZone === undefined || named.zone === condition.inZone) &&
          matchesFilter(
            state,
            named,
            { ...condition.filter, zone: named.zone },
            {
              controller: ctx.controller,
              source: ctx.source,
              // CR 205.2a: "shares a card type with that spell" reads the spell the trigger is about.
              ...(ctx.triggerSubject === undefined ? {} : { triggerSubject: ctx.triggerSubject }),
              ...(ctx.triggerDamage === undefined ? {} : { triggerDamage: ctx.triggerDamage }),
              ...(secret === undefined ? {} : { sourceChosen: { player: secret.player } }),
              // CR 201.4, 608.2d (Predict): "a card with the chosen name" reads the name chosen as this resolved.
              ...(ctx.chosenCardNames === undefined
                ? {}
                : { chosenCardNames: ctx.chosenCardNames }),
            },
          )
        );
      });
    }
    case 'discardedAsCostMatches': {
      // CR 602.2b, 701.9a, 608.2h: the card the cost discarded, as it is in the graveyard (or exile) or as it last was once it has left, against the filter.
      return (ctx.costDiscarded ?? []).some((id) => {
        const named = objectOrLki(state, id);
        return (
          named !== null &&
          matchesFilter(
            state,
            named,
            { ...condition.filter, zone: named.zone },
            { controller: ctx.controller, source: ctx.source },
          )
        );
      });
    }
    case 'sacrificedAsCostMatches': {
      // CR 118.8, 608.2h, 113.7a (Nasty End): the permanent the cost sacrificed, as it last was on the battlefield, against the filter. A spell carries what it sacrificed on the stack, or
      // its last-known information does once it has left; an activated ability reads what its own cost sacrificed from its resolution.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const sacrificed = ctx.costSacrificed ?? source?.stack?.sacrificedAsCost ?? [];
      return sacrificed.some((id) => {
        const named = objectOrLki(state, id);
        return (
          named !== null &&
          matchesFilter(
            state,
            named,
            { ...condition.filter, zone: named.zone },
            { controller: ctx.controller, source: ctx.source },
          )
        );
      });
    }
    case 'returnedAsCostMatches': {
      // CR 602.2b, 118.3, 113.7a (Wonderscape Sage): the permanent the cost returned to its owner's hand, as it last was on the battlefield, against the filter.
      return (ctx.costReturned ?? []).some((id) => {
        const named = objectOrLki(state, id);
        return (
          named !== null &&
          matchesFilter(
            state,
            named,
            { ...condition.filter, zone: named.zone },
            { controller: ctx.controller, source: ctx.source },
          )
        );
      });
    }
    case 'diedThisWay': {
      // CR 700.4, 608.2h (Saw in Half): the creature the reference names was destroyed by this resolution's `destroy` and went to a graveyard (a token, which ceases to exist there, counts).
      if ((ctx.thisWay?.destroyed ?? 0) < 1) return false;
      const [id] = resolveObjects(
        state,
        condition.of,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.moved === undefined ? {} : { moved: ctx.moved }),
          ...(ctx.triggerSubject === undefined ? {} : { triggerSubject: ctx.triggerSubject }),
        },
        ctx.targets ?? [],
      );
      const known = id === undefined ? undefined : state.lki[id];
      if (known === undefined) return false;
      if (known.object.token !== null) return true;
      const successor = known.successor === undefined ? undefined : state.objects[known.successor];
      return successor?.zone === 'graveyard';
    }
    case 'giftPromised': {
      // CR 702.174k (D-135): the spell carries the chosen player on the stack, the permanent that came from it remembers
      // it, and last-known information says once either has left (CR 113.7a), as `kicked` does.
      const source = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return source !== null && (source.stack?.giftTo !== undefined || source.giftTo !== undefined);
    }
    case 'opponentControlsAtLeast': {
      // D-135: some one opponent controls at least `count` battlefield permanents that match, as "you" is that opponent.
      return opponentsOf(state, ctx.controller).some((opponent) => {
        const filter = {
          ...condition.filter,
          zone: 'battlefield' as const,
          controller: 'you' as const,
        };
        let count = 0;
        for (const id of objectsInZone(state, 'battlefield')) {
          if (
            matchesFilter(state, getObject(state, id), filter, {
              controller: opponent,
              source: ctx.source,
            })
          ) {
            count += 1;
          }
        }
        return count >= condition.count;
      });
    }
    case 'opponentControlsNone': {
      // CR 109.4 (Hagra Mauling): some one opponent controls no battlefield permanent that matches, as "you" is that opponent.
      return opponentsOf(state, ctx.controller).some((opponent) => {
        const filter = {
          ...condition.filter,
          zone: 'battlefield' as const,
          controller: 'you' as const,
        };
        return !objectsInZone(state, 'battlefield').some((id) =>
          matchesFilter(state, getObject(state, id), filter, {
            controller: opponent,
            source: ctx.source,
          }),
        );
      });
    }
    case 'playerAttackedYouLastTurn':
      // CR 508.6 (Avenge): the players each other player attacked in the last turn they took (`rolledAttackedLastTurn`, kept as that turn ends).
      return Object.entries(state.attackedLastTurn ?? {}).some(
        ([seat, attacked]) => Number(seat) !== ctx.controller && attacked.includes(ctx.controller),
      );
    case 'controlsGreatest': {
      // D-139: among the permanents that match, the largest value of the stat; the condition's controller controls one that
      // has it (a tie counts for each tied permanent). A permanent with no such stat is left out.
      const everyone = {
        ...condition.filter,
        zone: 'battlefield' as const,
        controller: 'any' as const,
      };
      const valued: { controller: SeatId; value: number }[] = [];
      for (const id of objectsInZone(state, 'battlefield')) {
        const obj = getObject(state, id);
        if (!matchesFilter(state, obj, everyone, ctx)) continue;
        const value = statOf(state, id, condition.stat);
        if (value !== null) valued.push({ controller: controllerOf(state, obj), value });
      }
      if (valued.length === 0) return false;
      const top = Math.max(...valued.map((v) => v.value));
      return valued.some((v) => v.value === top && v.controller === ctx.controller);
    }
    case 'damagedDealtExcessThisTurn':
      // CR 120.10, 603.4: the creature the trigger's combat damage was dealt to has been dealt excess damage this turn (by the id it had then).
      return (
        ctx.triggerDamagedObject !== undefined &&
        (state.turnLog.excessDamage?.[ctx.triggerDamagedObject] ?? 0) > 0
      );
    case 'amountIs': {
      // D-131: any state-reading amount against a number, as it is now (the validator allows only amounts that need
      // no target, X, trigger subject or earlier instruction).
      const n = amountOf(
        state,
        condition.amount,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.chosenPlayer === undefined ? {} : { chosenPlayer: ctx.chosenPlayer }),
          // CR 608.2h (Nezumi Graverobber): the owner of a targeted card, for "that graveyard".
          ...(ctx.targets === undefined ? {} : { targets: ctx.targets }),
        },
        ctx.targets ?? [],
      );
      if (condition.compare.cmp === 'atLeast') return n >= condition.compare.value;
      if (condition.compare.cmp === 'atMost') return n <= condition.compare.value;
      return n === condition.compare.value;
    }
    case 'amountIsPrime': {
      // Zimone, All-Questioning: the state-reading amount as it is now (the validator allows only amounts that need no target, X, trigger subject or earlier instruction).
      const n = amountOf(
        state,
        condition.amount,
        { controller: ctx.controller, source: ctx.source },
        [],
      );
      return isPrime(n);
    }
    case 'amountGreaterThan': {
      // CR 603.4, 608.2c (ED-E, Lonesome Eyebot): both amounts as they are now (the validator allows only amounts that need no target, X, trigger subject or earlier instruction).
      const reads = { controller: ctx.controller, source: ctx.source };
      return (
        amountOf(state, condition.amount, reads, []) > amountOf(state, condition.than, reads, [])
      );
    }
    case 'classLevelIs':
      // CR 716.2a, 716.2d (D-235): the level of the permanent the ability belongs to; none is level 1.
      return (
        (ctx.source === null ? 1 : (state.objects[ctx.source]?.level ?? 1)) === condition.level
      );
    case 'playerHasDesignation': {
      // D-131, CR 725: whether the holder of the designation is one of the players the selector names. Nobody has
      // it until an effect gives it (CR 725.1).
      // The city's blessing (CR 702.131c, D-264) can be had by several players, so it is any of them.
      const holders =
        condition.asTurnBegan === true
          ? monarchAsTurnBegan(state)
          : designationHolders(state, condition.designation);
      if (holders.length === 0) return false;
      // (The validator lets a condition name only players that need neither a target nor the trigger subject.)
      const named = resolvePlayers(
        state,
        condition.player,
        { controller: ctx.controller, source: ctx.source },
        [],
      );
      return named.some((seat) => holders.includes(seat));
    }
    case 'completedDungeon':
      // CR 309.7, 701.49c (Sarevok's Tome): a player who completed a dungeon at some time in the game.
      return resolvePlayers(
        state,
        condition.player,
        { controller: ctx.controller, source: ctx.source },
        [],
      ).some((seat) => (getSeat(state, seat).dungeonsCompleted ?? 0) > 0);
    case 'playerHasRadCounters':
      // CR 122.1i, 728.1: one of the players the selector names has a rad counter. (The validator lets a condition name only players that need neither a target nor the trigger subject.)
      return resolvePlayers(
        state,
        condition.player,
        { controller: ctx.controller, source: ctx.source },
        [],
      ).some((seat) => (getSeat(state, seat).rad ?? 0) > 0);
    case 'maxSpeed': {
      // CR 702.179e: speed is 4. (The validator lets a condition name only players that need neither a target nor the trigger subject.)
      return resolvePlayers(
        state,
        condition.player,
        { controller: ctx.controller, source: ctx.source },
        [],
      ).some((seat) => hasMaxSpeed(state, seat));
    }
    case 'ownTurnNumber': {
      // CR 500.1 (D-149): the controller's own turn, and how many turns they have had (this one included).
      if (state.turn.activeSeat !== ctx.controller) return false;
      const turns = getSeat(state, ctx.controller).turnsTaken;
      if (condition.compare.cmp === 'atLeast') return turns >= condition.compare.value;
      if (condition.compare.cmp === 'atMost') return turns <= condition.compare.value;
      return turns === condition.compare.value;
    }
    case 'sameNameAtLeast': {
      // D-149: some name shared by `count` permanents the controller controls that match the filter.
      const filter = {
        ...condition.filter,
        zone: 'battlefield' as const,
        controller: 'you' as const,
      };
      const byName = new Map<string, number>();
      for (const id of objectsInZone(state, 'battlefield')) {
        const obj = getObject(state, id);
        if (!matchesFilter(state, obj, filter, ctx)) continue;
        const name = derive(state, obj).name;
        byName.set(name, (byName.get(name) ?? 0) + 1);
      }
      return [...byName.values()].some((n) => n >= condition.count);
    }
    case 'attackedHasMoreLifeThanOtherOpponent': {
      // CR 603.4, 508.6 (D-648): the opponent the declaration attacked against the other opponents of the controller still in the game.
      const attacked = ctx.triggerAttacked?.[0];
      if (attacked === undefined) return false;
      const life = getSeat(state, attacked).life;
      return opponentsOf(state, ctx.controller).some(
        (other) => other !== attacked && getSeat(state, other).life < life,
      );
    }
    case 'attackersAtYouAtLeast':
      // CR 508.1b, 603.4 (D-643): the creatures declared at me or at a planeswalker I control, read from the declaration.
      return (
        (ctx.triggerAttackedAt ?? []).filter((seat) => seat === ctx.controller).length >=
        condition.count
      );
    case 'noOpponentHasMoreLifeThanAttacked': {
      // CR 603.4, 508.1b, 119.1 (Sword Coast Sailor): the player the declaration attacked against every opponent of the controller still in the game; the controller is not compared.
      const attacked = ctx.triggerAttacked?.[0];
      if (attacked === undefined) return false;
      const life = getSeat(state, attacked).life;
      return opponentsOf(state, ctx.controller).every(
        (other) => getSeat(state, other).life <= life,
      );
    }
    case 'attackedHasMoreLifeThanYou': {
      // CR 603.2, 119.1 (Namor): the player the declaration attacked has a greater life total than the controller, read as the attack happens.
      const attacked = ctx.triggerAttacked?.[0];
      return (
        attacked !== undefined &&
        getSeat(state, attacked).life > getSeat(state, ctx.controller).life
      );
    }
    case 'attackedPlayerHasDesignation': {
      // CR 725.1, 508.1b, 603.2, 603.4 (The Spear of Bashenga, M'Baku): the player the creature was declared as attacking has the designation (the monarch) now.
      const attacked = ctx.triggerAttacked?.[0];
      return (
        attacked !== undefined &&
        designationHolders(state, condition.designation).includes(attacked)
      );
    }
    case 'attackedPlayerPoisoned':
      // CR 508.1b, 603.4 (Norn's Decree): a player poisoned has one or more poison counters; read from the declaration of the attack event this trigger came from.
      return (ctx.triggerAttacked ?? []).some((seat) => getSeat(state, seat).poison > 0);
    case 'attackersAttackedYou':
      // CR 508.1b (D-149): read from the declaration of the attack event this trigger came from.
      return (ctx.triggerAttacked ?? []).includes(ctx.controller);
    case 'duringStep':
      // CR 500.1, 506.1 (D-139): the game is in this step of a combat phase now.
      return state.turn.step === condition.step;
    case 'cardLeftYourGraveyard':
      // CR 400.7 (D-206): the turn log, read now.
      // Syrix (CR 400.7): "a creature card left your graveyard this turn" reads the card types the card had in the graveyard.
      if (condition.types !== undefined) {
        const types = condition.types;
        return (state.turnLog.leftGraveyardCards ?? []).some(
          (c) => c.seat === ctx.controller && c.types.some((t) => types.includes(t)),
        );
      }
      return state.turnLog.leftGraveyard.includes(ctx.controller);
    case 'descendedThisTurn': {
      // A permanent card put into a graveyard of the controller from anywhere this turn (`TurnLog.graveyardEntries`: cards only, by owner, with their card types in the graveyard).
      // Raphael, Fiendish Savior (`types`): a card of one of those card types instead.
      const types = condition.types;
      return state.turnLog.graveyardEntries.some(
        (e) =>
          e.seat === ctx.controller &&
          e.types.some((t) => (types === undefined ? isPermanentType(t) : types.includes(t))),
      );
    }
    case 'playedLandThisTurn':
      // CR 305.1, 305.2: the land plays of the controller this turn (a land put onto the battlefield by an effect is not played).
      return getSeat(state, ctx.controller).landsPlayedThisTurn > 0;
    case 'manaSpentAtLeast': {
      // CR 601.2h (D-206): the spell that caused the cast trigger, as it is on the stack.
      const spell =
        ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
      // Issue 1125 (Inga and Esika, CR 106.3): "mana from creatures": only the mana a source of that card type made.
      return manaSpentOf(spell, condition.fromType) >= condition.count;
    }
    case 'manaSpentLessThanManaValue': {
      // CR 601.2h, 202.3, 603.4: the mana spent on the spell that caused the cast trigger against its mana value (its X counted while it is on the stack, last-known information once it has left).
      const spell =
        ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
      if (spell === null) return false;
      const value = amountOf(
        state,
        { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
        { controller: ctx.controller, source: ctx.source, triggerSubject: spell.id },
        [],
      );
      return manaSpentOf(spell) < value;
    }
    case 'manaSpentMoreThanSourcePower': {
      // CR 601.2h, 603.4, 608.2h: the spell that caused the cast trigger against the power of the ability's source.
      const spell =
        ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
      if (spell === null) return false;
      const power = amountOf(
        state,
        { kind: 'powerOf', of: { kind: 'this' } },
        { controller: ctx.controller, source: ctx.source },
        [],
      );
      return manaSpentOf(spell) > power;
    }
    case 'manaSpentFromSubtype': {
      // CR 601.2h, 205.3i: the spell that caused the cast trigger, as it is on the stack or as it last was; a copy was not cast and has no mana spent on it (CR 707.10).
      const spell =
        ctx.triggerSubject === undefined ? null : objectOrLki(state, ctx.triggerSubject);
      return (spell?.stack?.manaSpent?.fromSubtypes?.[condition.subtype] ?? 0) > 0;
    }
    case 'spellTargets': {
      if (ctx.spellTargetsMayHold === true) return true;
      // CR 601.2c, 601.2f (D-207): a target the source spell chose that the filter matches.
      const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return targetsRead(spell?.stack?.chosenTargets, ctx.spellTargetsAssumed).some((t) => {
        if (t.kind !== 'object') return false;
        const target = objectOrLki(state, t.id);
        return (
          target !== null &&
          matchesFilter(state, target, condition.filter, {
            controller: ctx.controller,
            source: ctx.source,
          })
        );
      });
    }
    case 'colorlessManaSpentAtLeast': {
      // CR 106.1, 601.2h (Desecrate Reality): the colorless mana spent on the source spell, as it is on the stack or as it last was; a copy was not cast and has none (CR 707.10).
      const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return (spell?.stack?.manaSpent?.colorless ?? 0) >= condition.count;
    }
    case 'castFromZone': {
      // CR 601.2a (D-206): the zone the source spell was cast from, read from its last-known information when it has left the stack.
      const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
      return spell?.stack?.castFrom === condition.zone;
    }
    case 'castAnotherSameNameThisGame': {
      // CR 601.2i, 400.7: a spell the controller cast this game with the source's name, and not the source (the same card cast again is another object).
      const spell = ctx.source === null ? null : objectOrLki(state, ctx.source);
      if (spell === null || ctx.source === null) return false;
      const name = derive(state, spell).name;
      return (state.spellsCastThisGame ?? []).some(
        (c) => c.seat === ctx.controller && c.name === name && c.object !== ctx.source,
      );
    }
    case 'wasCast': {
      // CR 601.2a, 603.4: the permanent came from a spell that was cast (the spell remembers where from), read from last-known information once it has left.
      const permanent = ctx.source === null ? null : objectOrLki(state, ctx.source);
      const castFrom = permanent?.castFrom ?? permanent?.stack?.castFrom;
      // Amped Raptor (CR 601.2a, 608.2c): "if you cast it from your hand": the zone the spell was cast from.
      return (
        castFrom !== undefined && (condition.from === undefined || castFrom === condition.from)
      );
    }
    case 'yourTurn':
      // CR 611.3a, 613.8 (D-206): it is a turn of the controller.
      return state.turn.activeSeat === ctx.controller;
    case 'yourUpkeep':
      // CR 503.1 (Eternal Dragon): the upkeep step of a turn of the controller.
      return state.turn.step === 'upkeep' && state.turn.activeSeat === ctx.controller;
    case 'endOfCombatStep':
      // CR 511.1 (End of Combat Step), 602.5b (Desert): the end of combat step of any turn.
      return state.turn.step === 'endOfCombat';
    case 'opponentsEndStep':
      // CR 513.1: the end step of a turn of another player (an opponent of the controller, in any seat count).
      return state.turn.step === 'end' && state.turn.activeSeat !== ctx.controller;
    case 'sacrificedThisTurn':
      // CR 701.21a (Evendo Brushrazer): the controller sacrificed a permanent like this one this turn.
      return sacrificedThisTurnHolds(state, ctx.controller, condition);
    case 'destroyedThisTurn':
      // CR 701.8a (Cobra Trap): a spell or ability of an opponent destroyed a permanent of the controller this turn.
      return destroyedThisTurnHolds(state, ctx.controller, condition);
    case 'youWereAttackedThisCombat':
      // CR 508.1, 508.6 (Heavy Fog): a creature was declared attacking the controller as a player in the combat phase in progress.
      return (state.combatAttacks?.attacks ?? []).some((a) => a.player === ctx.controller);
    case 'beforeBlockers':
      // CR 500.1, 506.1, 509.1 (Berserker's Frenzy): "before combat or during combat before blockers are declared": every step ahead of the declare blockers step of the turn's combat.
      return (
        state.turn.step === 'untap' ||
        state.turn.step === 'upkeep' ||
        state.turn.step === 'draw' ||
        state.turn.step === 'precombatMain' ||
        state.turn.step === 'beginningOfCombat' ||
        state.turn.step === 'declareAttackers'
      );
    case 'beforeAttackers': {
      // CR 508.1 (Declare Attackers Step), 602.5b (Loyal Retainers), 506.1, 500.8 (Master Warcraft): the declaration is the turn-based action that begins the declare attackers step, so every
      // step ahead of it is "before attackers are declared", but only in the first combat phase of the turn: once a combat phase has ended, an additional main phase and the beginning of
      // an additional combat phase come after attackers were declared (the 2013-09-20 ruling of Master Warcraft). The beginning of combat step counts the phase it begins (`beginCombatRecord`), so it is 1 there in the first combat phase.
      const phases = state.turnLog.combatPhases ?? 0;
      switch (state.turn.step) {
        case 'untap':
        case 'upkeep':
        case 'draw':
        case 'precombatMain':
          return phases === 0;
        case 'beginningOfCombat':
          // 1 in a played game; 0 only when a test places the game in this step without the phase having been counted.
          return phases <= 1;
        default:
          return false;
      }
    }
    case 'yourMainPhase':
      // CR 505.1 (D-187): the precombat main phase or the postcombat main phase, of a turn of the controller.
      return (
        state.turn.activeSeat === ctx.controller &&
        (state.turn.phase === 'precombatMain' || state.turn.phase === 'postcombatMain')
      );
    case 'firstEndStep':
      // CR 513.1, 500.9: the first end step to begin this turn is going on.
      return state.turn.step === 'end' && state.turn.endStepsBegun === 1;
    case 'yourCombatPhase':
      // CR 506.1 (issue 144): the combat phase, of a turn of the controller (the beginning of combat, declare attackers, ... end of combat steps are all part of it).
      // `first` (CR 500.8): the first combat phase to begin this turn, so an additional combat phase is the second. `anyTurn`: "of the turn" (Hexplate Wallbreaker), whoever's turn it is.
      return (
        (condition.anyTurn === true || state.turn.activeSeat === ctx.controller) &&
        state.turn.phase === 'combat' &&
        (condition.first !== true || (state.turnLog.combatPhases ?? 0) === 1)
      );
    case 'chosenOption':
      // CR 607.2d, 614.12a (D-151): the option the source chose as it entered; read from last-known information once it has left (CR 113.7a).
      return chosenOf(state, ctx.source)?.option === condition.option;
    case 'attackingMostLife':
      // CR 702.105a (D-151): the source is attacking a player whose life total is not less than any other player's.
      return attackingMostLife(state, ctx.source);
    case 'attackersTotalPower':
      // D-151 (Pack tactics): the total power of the creatures the controller has attacking.
      return attackersTotalPower(state, ctx.controller) >= condition.atLeast;
    case 'enteredThisTurn':
      // D-151: permanents that entered under the controller's control this turn (Celebration).
      return enteredThisTurnHolds(state, ctx.controller, condition, ctx.source);
    case 'thisHarnessed':
      // CR 701.64b: the source is a permanent with the harnessed designation.
      return ctx.source !== null && state.objects[ctx.source]?.harnessed === true;
    case 'thisMonstrous':
      // CR 701.37b: the source is a permanent with the monstrous designation.
      return ctx.source !== null && state.objects[ctx.source]?.monstrous === true;
    case 'thisSaddled':
      // CR 702.171b: the source is a permanent that became saddled this turn.
      return ctx.source !== null && state.objects[ctx.source]?.saddledTurn === state.turn.number;
    case 'thisRenowned':
      // CR 702.112b: the source is a permanent with the renowned designation.
      return ctx.source !== null && state.objects[ctx.source]?.renowned === true;
    case 'thisEnteredThisTurn':
      // D-423, CR 400.7: the source is the object that entered the battlefield this turn (a permanent that left and came back is a new object).
      return ctx.source !== null && state.turnLog.entered.some((e) => e.object === ctx.source);
    case 'cardsInGraveyard': {
      if (condition.filter === undefined) {
        return cardsInGraveyardHolds(state, ctx.controller, condition);
      }
      // CR 404.1, 205.3m (Tomb Tyrant): the cards of the controller's graveyard that the filter matches, counted as the condition is read.
      const filter = { ...condition.filter, zone: 'graveyard' as const };
      let count = 0;
      for (const id of getSeat(state, ctx.controller).graveyard) {
        const card = state.objects[id];
        if (card !== undefined && matchesFilter(state, card, filter, ctx)) count += 1;
      }
      const { compare } = condition;
      return compare.cmp === 'atLeast'
        ? count >= compare.value
        : compare.cmp === 'atMost'
          ? count <= compare.value
          : count === compare.value;
    }
    case 'cardsInLibrary':
      return cardsInLibraryHolds(state, ctx.controller, condition.compare);
    case 'aPlayerCardsInHand':
      return aPlayerCardsInHandHolds(state, condition.compare);
    case 'playerDealtDamage':
      // D-151, CR 120.3: the damage dealt to the controller, or to an opponent, this turn.
      return playerDealtDamageHolds(state, ctx.controller, condition);
    case 'combatDamagedBy':
      // D-475, CR 120.2a: combat damage a player was dealt this turn by a source of the kind, as it was when it dealt it.
      return combatDamagedByHolds(state, ctx.controller, condition);
    case 'lifeGainedThisTurn':
      // D-252, CR 119.3: the life the controller has gained this turn, from the turn log.
      return lifeGainedThisTurnHolds(state, ctx.controller, condition);
    case 'lifeGainedAndLostThisTurn':
      return (
        lifeGainedThisTurnHolds(state, ctx.controller, {
          kind: 'lifeGainedThisTurn',
          atLeast: 1,
        }) && getSeat(state, ctx.controller).lifeLostThisTurn > 0
      );
    case 'youLostLifeThisTurn':
      // CR 119.3, 603.4: the life the controller has lost this turn (the seat's per-turn counter, reset as the turn ends); `orGained` also holds when they gained life this turn.
      return youLostLifeThisTurnHolds(state, ctx.controller, condition);
    case 'aPlayerLostLifeThisTurn':
      // CR 119.3: some player still in the game has lost at least that much life this turn (the seats' per-turn counters, reset as the turn ends).
      // `opponent` (Sygg, River Cutthroat; CR 102.2): the players other than the controller, including one who has since left the game (Scryfall ruling of 2008-05-01).
      return condition.opponent === true
        ? state.seats.some(
            (s) => s.id !== ctx.controller && s.lifeLostThisTurn >= condition.atLeast,
          )
        : state.seats.some((s) => !s.hasLost && s.lifeLostThisTurn >= condition.atLeast);
    case 'aPlayerDiscardedThisTurn':
      // CR 701.9, 603.4 (The Raven Man): any card discarded this turn, by any player (`TurnLog.discards`, gone with the turn); `opponent` (Tinybones, Trinket Thief; CR 102.2):
      // by a player other than the controller of the ability, however many opponents there are. One card is enough, and the condition holds once however many were discarded.
      return (state.turnLog.discards ?? []).some(
        (d) => condition.opponent !== true || d.seat !== ctx.controller,
      );
    case 'spellsCastThisTurn':
      // D-318, CR 601.2i: the spells the controller has cast this turn (copies are not cast, CR 707.10); D-444: only those with one of the card types they were cast with.
      return spellsCastThisTurnHolds(state, ctx.controller, condition, ctx.source);
    case 'cardsCycledThisTurn':
      // CR 702.29c: the cards the controller cycled this turn, as `TurnLog.cycles` records them.
      return (
        (state.turnLog.cycles ?? []).filter((s) => s === ctx.controller).length >= condition.atLeast
      );
    case 'spellsCastLastTurn': {
      // Issue 345, CR 601.2i: the spells each player cast in the turn before this one.
      const counts = state.lastTurnSpellsCast ?? [];
      return condition.mode === 'none'
        ? counts.every((n) => n === 0)
        : counts.some((n) => n >= (condition.atLeast ?? 1));
    }
    case 'loyaltyAbilityActivatedThisTurn':
      // CR 606.3 (The Chain Veil): a loyalty ability the controller activated this turn, whatever happened to its permanent since.
      return state.turnLog.activated.some(
        (a) => a.loyalty === true && a.activator === ctx.controller,
      );
    case 'attackedWithCreaturesThisTurn':
      // Issue 279, CR 508.1: the different creatures the controller declared as attackers this turn (the turn log keeps the ones that have died).
      return (
        new Set(
          state.turnLog.attackedWith.filter((a) => a.seat === ctx.controller).map((a) => a.object),
        ).size >= condition.atLeast
      );
    case 'thisAndOthersAttackedThisCombat': {
      // CR 508.1, 506.1 (Kytheon; unchecked): the source and at least `others` more creatures are among the attackers declared in this combat.
      const attackers = state.combat?.attackers ?? [];
      return (
        ctx.source !== null &&
        attackers.some((a) => a.object === ctx.source) &&
        attackers.filter((a) => a.object !== ctx.source).length >= condition.others
      );
    }
    case 'thisDealtDamageThisTurn':
      // CR 120.3 (Chandra, Fire of Kaladesh; unchecked): the damage the source itself has dealt this turn, from the turn log.
      return (
        ctx.source !== null &&
        (state.turnLog.damageBySource?.[ctx.source] ?? 0) >= condition.atLeast
      );
    case 'yourNoncombatDamageThisTurn':
      // CR 120.2b, 608.2h (Temple of Power): from the turn log, by the seat that controlled the source and its color then.
      return (
        (state.turnLog.noncombatDamage?.[`${ctx.controller}:${condition.color}`] ?? 0) >=
        condition.atLeast
      );
    case 'thisDealtCombatDamageToPlayerThisTurn':
      // CR 510.2, 603.4, 603.10a (Wave of Rats): the source dealt combat damage to a player this turn, by the id it had as it dealt it; a "dies" ability's source is that id (last-known information).
      return (
        ctx.source !== null && state.turnLog.combatDamaged.some((d) => d.source === ctx.source)
      );
    case 'thisInCombat':
      // CR 506.4 (Tromokratis): the source is attacking or blocking in the combat in progress.
      return (
        ctx.source !== null &&
        ((state.combat?.attackers ?? []).some((a) => a.object === ctx.source) ||
          (state.combat?.blocks ?? []).some((b) => b.blocker === ctx.source))
      );
    case 'thisAttackedThisTurn':
      // CR 702.142a (Boast): the source itself was declared as an attacker this turn (any combat phase).
      return ctx.source !== null && state.turnLog.attacked.includes(ctx.source);
    case 'defendingPlayerControlsMostCreatures': {
      // CR 508.5 (Hooded Horror): as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && defendingPlayerHasMostCreatures(state, source);
    }
    case 'defendingPlayerControlsAtLeast': {
      // CR 508.5 (Bouncing Beebles): as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && defendingPlayerControlsAtLeastHolds(state, condition, source);
    }
    case 'blockingOrBlockedBy': {
      // CR 506.4, 509.1g: read from the combat in progress for the source of the ability, as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && blockingOrBlockedByHolds(state, condition, source);
    }
    case 'attackingAlone': {
      // CR 506.5: read from the combat in progress for the source of the ability, as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && attackingAloneHolds(state, condition, source);
    }
    case 'attachedIsAttacking': {
      // CR 508.1 (Ace's Baseball Bat): read for the source of the ability, as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && attachedIsAttacking(state, source);
    }
    case 'attachedControlledByAnother': {
      // CR 303.4e, 613.1b (Dog Umbra): read for the source of the ability, as a static ability reads it.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && attachedControlledByAnother(state, source);
    }
    case 'thisDiscardedThisTurn':
      // CR 702.187b (Mayhem), 400.7: the card as it is now (a card that left its zone is a new object) was discarded this turn by the player the condition is read for.
      return (
        ctx.source !== null &&
        (state.turnLog.discards ?? []).some(
          (d) => d.object === ctx.source && d.seat === ctx.controller,
        )
      );
    case 'castFromGraveyardThisTurn':
      // Issue 159 (CR 601.2a, 602.2): a spell the controller cast from a graveyard this turn, or an ability of a card in a graveyard they activated this turn.
      return (
        state.turnLog.castSpells.some(
          (s) => s.seat === ctx.controller && s.fromGraveyard === true,
        ) || state.turnLog.activated.some((a) => a.fromGraveyard === ctx.controller)
      );
    case 'voteMost': {
      // CR 701.38a (Plea for Power): "if time gets more votes": more than every other option of the vote earlier in this resolution.
      if (ctx.votes === undefined) return false;
      const mine = ctx.votes[condition.option] ?? 0;
      return Object.entries(ctx.votes).every(
        ([option, n]) => option === condition.option || mine > n,
      );
    }
    case 'noObjectVotes':
      // CR 701.38a (Vault 11: Voter's Dilemma): "if no creature got votes": the vote finished and its tally has no permanent in it (abstentions are in no tally).
      return ctx.votes !== undefined && Object.keys(ctx.votes).length === 0;
    case 'voteTied': {
      // CR 701.38a: "if the vote is tied": more than one option has the most votes (the options that got fewer are not part of a tie).
      if (ctx.votes === undefined) return false;
      const most = Math.max(0, ...Object.values(ctx.votes));
      return most > 0 && Object.values(ctx.votes).filter((n) => n === most).length > 1;
    }
    case 'allChose': {
      // CR 101.4: "if each opponent chose silence": every choice of the latest `eachPlayerChooses` of this resolution (its tally) was the option, and somebody chose.
      const tally = Object.entries(ctx.votes ?? {});
      return tally.length > 0 && tally.every(([option]) => option === condition.option);
    }
    case 'choicesMatch': {
      // CR 101.4 (Expert-Level Safe): "if they match": two or more choices of the latest `eachPlayerChooses` of this resolution (its tally) and every one of them the same option.
      const tally = Object.values(ctx.votes ?? {});
      return tally.length === 1 && (tally[0] ?? 0) >= 2;
    }
    case 'coinFlipsWonAtLeast':
      // CR 705.2 (Yusri): at least that many of the flips of the resolution were won.
      return ctx.coinTally !== undefined && ctx.coinTally.won >= condition.count;
    case 'coinFlipsAllWon':
      // CR 705.2 (Squee's Revenge): every flip of the resolution was won, and there was one.
      return (
        ctx.coinTally !== undefined &&
        ctx.coinTally.made > 0 &&
        ctx.coinTally.won === ctx.coinTally.made
      );
    case 'coinFlipWon':
      // CR 705.2: the call of the coin flipped earlier in this resolution matched its result.
      return ctx.coinFlipWon === true;
    case 'clashWon':
      // CR 701.30d: the controller revealed a card with a higher mana value than every other card revealed in the clash earlier in this resolution.
      return ctx.clashWon === true;
    case 'dieResult': {
      // CR 706.2, 706.3a (D-271): the result of the die rolled earlier in this resolution against the number; no die rolled, no result.
      if (ctx.dieResult === undefined) return false;
      const { cmp, value } = condition.compare;
      if (cmp === 'atLeast') return ctx.dieResult >= value;
      if (cmp === 'atMost') return ctx.dieResult <= value;
      return ctx.dieResult === value;
    }
    case 'rolledAtLeast':
      // CR 706.2 (Mr. House): the die whose roll triggered this ability showed the number or more (`triggerDamage` carries the result).
      return ctx.triggerDamage !== undefined && ctx.triggerDamage >= condition.value;
    case 'diceResultCount': {
      // CR 706.2 (Luck Bobblehead): "If you rolled 6 exactly seven times": how many of the dice rolled together show the result, against the number.
      if (ctx.diceResults === undefined) return false;
      const m = condition.match;
      const n = ctx.diceResults.filter((r) => ('even' in m ? r % 2 === 0 : r === m.equals)).length;
      const { cmp, value } = condition.compare;
      if (cmp === 'atLeast') return n >= value;
      if (cmp === 'atMost') return n <= value;
      return n === value;
    }
    case 'dieResultAbove': {
      // CR 706.2, 706.3b (Sword of Hours): "the result is greater than the damage dealt": the result of the die rolled earlier in this resolution against an amount, strictly.
      if (ctx.dieResult === undefined) return false;
      const than = amountOf(
        state,
        condition.than,
        {
          controller: ctx.controller,
          source: ctx.source,
          ...(ctx.triggerDamage === undefined ? {} : { triggerDamage: ctx.triggerDamage }),
        },
        [],
      );
      return ctx.dieResult > than;
    }
    case 'thisInYourGraveyard': {
      // CR 113.6b, 603.4, 400.7 (D-271): the card itself is in its owner's graveyard, and the owner is the controller of the ability (the card has no
      // controller in a graveyard, CR 108.4a). A card that has left is another object, so it is read live, never from last-known information.
      const source = ctx.source === null ? undefined : state.objects[ctx.source];
      return source !== undefined && source.zone === 'graveyard' && source.owner === ctx.controller;
    }
    case 'thisSolved': {
      // CR 719.3a, 719.3b, 400.7: the permanent itself is on the battlefield with the solved designation; read live, a permanent that left is a new object.
      const permanent = ctx.source === null ? undefined : state.objects[ctx.source];
      return permanent?.zone === 'battlefield' && permanent.solved === true;
    }
    case 'thisSuspended': {
      // CR 702.62b, 603.4, 400.7: the card itself is in exile, has Suspend and a time counter; read live, a card that left exile is another object.
      const card = ctx.source === null ? undefined : state.objects[ctx.source];
      return (
        card !== undefined &&
        card.zone === 'exile' &&
        (card.counters[TIME_COUNTER] ?? 0) >= 1 &&
        derive(state, card).abilities.some(
          (a) => a.kind === 'keyword' && a.keyword.kind === 'suspend',
        )
      );
    }
    case 'thisExiled': {
      // CR 113.6b, 603.4, 400.7 (Cosima): the card itself is in exile and its owner is the controller of the ability; read live, a card that left exile is another object.
      const card = ctx.source === null ? undefined : state.objects[ctx.source];
      return card !== undefined && card.zone === 'exile' && card.owner === ctx.controller;
    }
    case 'thisInCommandOrBattlefield': {
      // CR 113.6b, 603.4, 400.7 (Eminence): the live object, in the command zone or on the battlefield; one that changed zones is a new object elsewhere.
      const self = ctx.source === null ? undefined : state.objects[ctx.source];
      return self?.zone === 'command' || self?.zone === 'battlefield';
    }
    case 'thisInCommandZone': {
      // CR 113.6b, 603.4, 400.7: the live object in the command zone; a commander that was cast is a new object elsewhere.
      const self = ctx.source === null ? undefined : state.objects[ctx.source];
      return self?.zone === 'command';
    }
    case 'thisOnBattlefield': {
      // CR 603.4, 400.7 (Animate Dead): "if it's on the battlefield": the live object, which is a new one elsewhere once it has left.
      const from = ctx.source === null ? undefined : state.objects[ctx.source];
      return from?.zone === 'battlefield';
    }
    case 'controlsRingBearer':
      // CR 701.54e (D-196): a creature on the battlefield under the controller's control with their Ring-bearer designation.
      return ringBearerOf(state, ctx.controller) !== null;
    case 'thisIsRingBearer': {
      // CR 701.54e: the permanent the ability belongs to is the Ring-bearer of the controller, on the battlefield under their control.
      const self = ctx.source === null ? undefined : state.objects[ctx.source];
      return self !== undefined && isRingBearerOf(state, self, ctx.controller);
    }
    case 'ringTemptedAtLeast':
      // CR 701.54c: how many times the Ring has tempted the controller.
      return ringLevel(state, ctx.controller) >= condition.times;
    case 'subjectControllerHasMore': {
      // CR 603.4, 109.4 (D-229): "that player", the controller of the land that entered, has more of the stat than the controller of the ability.
      if (ctx.triggerSubject === undefined) return false;
      const subject = objectOrLki(state, ctx.triggerSubject);
      if (subject === null) return false;
      const them = controllerOf(state, subject);
      return (
        playerStatOf(state, them, condition.stat) >
        playerStatOf(state, ctx.controller, condition.stat)
      );
    }
    case 'subjectEnlisted': {
      // CR 702.154a, 702.154c (Aradesh): the creature the event is about tapped a creature for its enlist ability as this combat's attackers were declared.
      if (ctx.triggerSubject === undefined) return false;
      return (state.combat?.attackers ?? []).some(
        (a) => a.object === ctx.triggerSubject && a.enlisted !== undefined,
      );
    }
    case 'subjectHadToAttack': {
      // CR 508.1d, 701.15b (Firkraag): the creature the event is about was required to attack as this combat's attackers were declared.
      if (ctx.triggerSubject === undefined) return false;
      return (state.combat?.attackers ?? []).some(
        (a) => a.object === ctx.triggerSubject && a.hadToAttack === true,
      );
    }
    case 'subjectControlledByYou': {
      // CR 603.10a, 608.2h, 109.4: "if you control that creature": the permanent the event is about, under the control it has now or had as it left.
      if (ctx.triggerSubject === undefined) return false;
      const subject = objectOrLki(state, ctx.triggerSubject);
      return subject !== null && controllerOf(state, subject) === ctx.controller;
    }
    case 'subjectGreaterThanEach': {
      // CR 603.10a, 113.7a, 208.1, 608.2c (Selvala): "if its power is greater than each other creature's power": the stat the permanent has now, or had as it left, against every other
      // battlefield permanent the filter matches, whoever controls it, read as the instruction comes up.
      if (ctx.triggerSubject === undefined) return false;
      const pt = ptNow(state, ctx.triggerSubject);
      if (pt === null) return false;
      const mine = condition.stat === 'power' ? pt.power : pt.toughness;
      const filter = {
        ...condition.filter,
        zone: 'battlefield' as const,
        controller: 'any' as const,
      };
      for (const id of objectsInZone(state, 'battlefield')) {
        if (id === ctx.triggerSubject) continue;
        if (!matchesFilter(state, getObject(state, id), filter, ctx)) continue;
        const theirs = statOf(state, id, condition.stat);
        if (theirs !== null && theirs >= mine) return false;
      }
      return true;
    }
    case 'subjectMatches': {
      // CR 603.10a, 113.7a (Endless Evil): "if that creature was a Horror": the permanent the event is about, as it is or as it last was once it has left, against the filter in the
      // zone it is in (a creature that died is read from its last-known information, with the types it had on the battlefield).
      if (ctx.triggerSubject === undefined) return false;
      const subject = objectOrLki(state, ctx.triggerSubject);
      return (
        subject !== null &&
        matchesFilter(
          state,
          subject,
          { ...condition.filter, zone: subject.zone },
          { controller: ctx.controller, source: ctx.source },
        )
      );
    }
    case 'notAddedManaWithThisAbility':
      // Carpet of Flowers (CR 603.4): from the turn log of the permanent with the ability.
      return ctx.source !== null && !(state.turnLog.manaFromAbility ?? []).includes(ctx.source);
    case 'subjectWasAloneInCombat':
      // CR 506.5, 603.10a: how it was in combat as it last existed on the battlefield.
      return (
        ctx.triggerSubject !== undefined && state.lki[ctx.triggerSubject]?.aloneInCombat === true
      );
    case 'subjectStat': {
      // CR 603.10a, 113.7a, 208.1: "if its toughness was less than 1": the power or toughness the permanent has now, or had as it left the battlefield.
      if (ctx.triggerSubject === undefined) return false;
      const pt = ptNow(state, ctx.triggerSubject);
      if (pt === null) return false;
      const value = condition.stat === 'power' ? pt.power : pt.toughness;
      if (condition.compare.cmp === 'atLeast') return value >= condition.compare.value;
      if (condition.compare.cmp === 'atMost') return value <= condition.compare.value;
      return value === condition.compare.value;
    }
    case 'putCountersThisTurn':
      // CR 122.6, 603.4: the counters this player put this turn, from the turn log.
      return (state.turnLog.countersPut ?? []).some(
        (e) =>
          e.seat === ctx.controller &&
          (condition.counter === undefined || e.counter === condition.counter) &&
          (condition.onType === undefined || e.types.includes(condition.onType)),
      );
    case 'counterPutOnThisThisTurn':
      // CR 122.6, 603.4 (Wakka): a counter (of the kind, when named) put on the permanent with this ability this turn by anyone, from the turn log.
      return (
        ctx.source !== null &&
        (state.turnLog.countersPutOn ?? []).some(
          (e) =>
            e.object === ctx.source &&
            (condition.counter === undefined || e.counter === condition.counter) &&
            (condition.by === undefined || e.by === ctx.controller),
        )
      );
    case 'subjectPowerLessThanThis': {
      // CR 208.1, 113.7a, 608.2c (Shelinda): the power of the permanent the trigger is about against the power of the permanent with the ability, each as it is or as it last was.
      if (ctx.source === null || ctx.triggerSubject === undefined) return false;
      const subject = ptNow(state, ctx.triggerSubject);
      const source = ptNow(state, ctx.source);
      return subject !== null && source !== null && subject.power < source.power;
    }
    case 'subjectSharesNameWith': {
      // CR 201.2, 603.4, 603.10a (Guardian Project): the permanent the event is about has the name of another object that one of the filters matches, each as it is now.
      if (ctx.triggerSubject === undefined) return false;
      const subject = objectOrLki(state, ctx.triggerSubject);
      if (subject === null) return false;
      const name = derive(state, subject).name;
      return condition.among.some((filter) =>
        objectsInZone(state, filter.zone ?? 'battlefield').some((id) => {
          if (id === ctx.triggerSubject) return false;
          const other = getObject(state, id);
          return (
            derive(state, other).name === name &&
            matchesFilter(state, other, filter, {
              controller: ctx.controller,
              source: ctx.source,
            })
          );
        }),
      );
    }
    case 'defendingPlayerHasMore': {
      // CR 508.5, 603.4, 109.4 (Aerial Surveyor): the defending player of the creature with this ability has more of the stat than the controller, read as it triggers and as it
      // resolves; the creature stays listed in the combat after it has left, so the player is still known (CR 506.4).
      const defending = defendingPlayerOfAbility(state, ctx);
      return (
        defending !== null &&
        playerStatOf(state, defending, condition.stat) >
          playerStatOf(state, ctx.controller, condition.stat)
      );
    }
    case 'triggerPlayerHasMore':
      // CR 603.4, 110.2: "that player", the player the event is about, has more of the stat than the controller of the ability.
      return (
        ctx.triggerPlayer !== undefined &&
        playerStatOf(state, ctx.triggerPlayer, condition.stat) >
          playerStatOf(state, ctx.controller, condition.stat)
      );
    case 'triggerPlayerTurn':
      // CR 603.4, 500.1: "that player", the player the event is about, is the active player.
      return ctx.triggerPlayer !== undefined && state.turn.activeSeat === ctx.triggerPlayer;
    case 'triggerPlayerAttackedYouLastTurn':
      // CR 508.6, 603.4 (O-Kagachi): "that player", the player the event is about, declared attackers at the controller of the ability in the last turn that player took.
      return (
        ctx.triggerPlayer !== undefined &&
        (state.attackedLastTurn?.[ctx.triggerPlayer] ?? []).includes(ctx.controller)
      );
    case 'triggerPlayerIsOpponent':
      // CR 603.2b, 102.2: "that player", the player the event is about, is an opponent of the controller of the ability.
      return (
        ctx.triggerPlayer !== undefined &&
        opponentsOf(state, ctx.controller).includes(ctx.triggerPlayer)
      );
    case 'triggerPlayerControlsCommander':
      // CR 903.3d, 608.2c: "that player", the player the event is about, controls a commander as the instruction comes up.
      return (
        ctx.triggerPlayer !== undefined &&
        controlsCommander(state, ctx.triggerPlayer, { kind: 'controlCommander' })
      );
    case 'triggerPlayerControlsAtLeast': {
      // CR 603.4, 109.4, 122.1 (Turf War): "that player controls one or more lands with contested counters on them", read through `controllerOf` for the player of the event.
      if (ctx.triggerPlayer === undefined) return false;
      const filter = { ...condition.filter, zone: 'battlefield' as const };
      let count = 0;
      for (const id of objectsInZone(state, 'battlefield')) {
        const obj = getObject(state, id);
        if (controllerOf(state, obj) !== ctx.triggerPlayer) continue;
        if (matchesFilter(state, obj, filter, ctx)) count += 1;
      }
      return count >= condition.count;
    }
    case 'triggerPlayerHasMost': {
      // CR 608.2c (Battle Angels of Tyr): "that player" has more of the stat than each other player still in the game (a tie is not more).
      const seat = ctx.triggerPlayer;
      if (seat === undefined) return false;
      const n = playerStatOf(state, seat, condition.stat);
      return state.seats.every(
        (s, other) =>
          other === seat || s.hasLost === true || n > playerStatOf(state, other, condition.stat),
      );
    }
    case 'triggerPlayerStat': {
      // CR 402.1, 119.1, 608.2c: "that player" has so many cards in hand (or life, creatures, lands) as the instruction comes up.
      if (ctx.triggerPlayer === undefined) return false;
      const n = playerStatOf(state, ctx.triggerPlayer, condition.stat);
      const { cmp, value } = condition.compare;
      return cmp === 'atLeast' ? n >= value : cmp === 'atMost' ? n <= value : n === value;
    }
    case 'paired': {
      // CR 702.95b (D-286): the permanent the condition belongs to is paired with a creature now, both on the battlefield.
      const own = ctx.source === null ? undefined : state.objects[ctx.source];
      return own !== undefined && partnerOf(state, own) !== null;
    }
    case 'soulbondReady':
      // CR 702.95a, 603.4 (D-286): the intervening "if" of the two abilities soulbond stands for.
      return soulbondReadyHolds(state, condition, ctx);
    case 'ownsAndControlsNamed':
      // CR 701.42a, 603.4 (D-278): the source and a permanent with a name, both owned and controlled by the controller.
      return ownsAndControlsNamedHolds(state, condition, ctx.controller, ctx.source);
    case 'and':
      return condition.terms.every((t) => evaluateCondition(state, t, ctx));
    case 'or':
      return condition.terms.some((t) => evaluateCondition(state, t, ctx));
    case 'not':
      return !evaluateCondition(state, condition.term, ctx);
    default: {
      const unreachable: never = condition;
      return unreachable;
    }
  }
}
