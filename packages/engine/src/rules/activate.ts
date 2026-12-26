/**
 * Activating an activated ability (CR 602.2) as a transaction, like casting a spell (rules/cast.ts,
 * SPEC 17.1 A3). CR 602.2b says the process is that of CR 601.2b-i, so the steps are:
 *
 *   a. the ability is created on the stack as an object that is not a card   beginActivate (602.2a)
 *   b. the modes, if the ability is modal (CR 700.2a, D-114)                 the `chooseModes` decision
 *      (toActivationModes)
 *   b. the value of X, if the cost has an {X} or "pay X life"                 the `chooseX` decision
 *                                                                             (toActivationX, D-103)
 *   c. targets                                                                the `targets` decision
 *   f-h. costs: {T}, life, counters, "discard this card", then mana           payCosts
 *        (the `payMana` decision, shared with spells), then the sacrifice     payRest
 *        (the `choosePermanent` decision with `forCost`), then the cards to discard (the
 *        `chooseCards` decision with `forCost`, D-095), or for a crew cost the creatures to tap
 *        (the same decision with `purpose: 'crew'`, CR 702.122a)
 *   i. the ability becomes activated, its controller receives priority        finishActivation
 *
 * The whole pre-activation state is kept in the `CastingContext`, so `cancel` before the last cost
 * is paid restores it (CR 733). Once the activation finishes the costs are paid for good; the legal
 * actions never offer an ability whose cost cannot be paid (rules/activate-legality.ts).
 *
 * Abilities are found by their index among the object's derived abilities, so Cycling's expansion
 * (rules/derive.ts) is activated like any other.
 */
import type { ObjectFilter, TargetSpec } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type {
  ActivationContext,
  CastingContext,
  GameObject,
  GameState,
  StackAbility,
} from '../state/types';
import { pushAbilityObject } from './ability-object';
import { readsActivationCount, resolutionKey } from './action-taken';
import { abilityManaCost, settledAbility, workedOutAbility } from './activate-adjust';
import { answerBlightCost, payBlight } from './activate-blight';
import { answerBounceCommander, answerBounceCost, payBounce } from './activate-bounce';
import {
  activationCosts,
  type CostBreakdown,
  namesOf,
  payImmediateCosts,
  sacrificeGroups,
} from './activate-costs';
import { activatedAbilitiesOf, activationRefusal, limitKeyOf } from './activate-legality';
import {
  answerRemoveCountersCost,
  answerRemoveCountersPick,
  payRemoveCounters,
} from './activate-remove-counters';
import {
  activationCostRefusal,
  affordableActivationSlots,
  payableActivationX,
} from './activate-targets';
import { answerUntapPermanentsCost, payUntap } from './activate-untap';
import { answerWaterbendCost, payWaterbend } from './activate-waterbend';
import {
  activationExileDecision,
  activationLinkedExileDecision,
  exileChosen,
  exileCostCandidates,
  graveyardOwners,
  linkedExileCandidates,
  linkedExileToGraveyard,
  opponentExileCandidates,
} from './activation-exile';
import { amountOf, statOf } from './amounts';
import { withArtifactActivation } from './artifact-activations';
import { becameTargetEvents } from './becomes-target';
import { crewCandidates, crewPowerOf, totalPower } from './crew';
import { crimeEvents } from './crime';
import { derive } from './derive';
import { discardCandidates, discardCostDecision, discardObjects } from './discard-cost';
import { targetSpecsOf } from './legality';
import { linkedExileX } from './linked-exile-x';
import { isLoyaltyAbility } from './loyalty';
import { payableSources } from './mana-engine';
import { unmaskBeforeTap } from './masked';
import {
  legalModeSets,
  type ModalText,
  modalOfAbility,
  modesDecision,
  specModes,
  withModesChosen,
} from './modes';
import { grantPriority } from './priority';
import { fail, ok, type Result } from './result';
import { sacrificeCandidates, sacrificePermanent, tapCandidates } from './sacrifice';
import { distinctAssignments } from './sacrifice-groups';
import { matchesFilter } from './select';
import { setPending } from './set-pending';
import { recordObjectsTogether } from './simultaneous';
import { sourceInfo } from './source-info';
import { maxTargetCountX, targetChoiceSpecs } from './target-choice';
import { discardMatchedTargets } from './target-payable';
import { collectTriggers } from './triggers';
import { abilityXCost, hasX, largestPayableX } from './x-value';

/** The transaction in progress, with the ability's cost split by how it is paid. */
function inProgress(
  state: GameState,
): { casting: CastingContext; activation: ActivationContext; costs: CostBreakdown } | null {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  if (!casting || !activation) return null;
  const costs = activationCosts(activation);
  return costs === null ? null : { casting, activation, costs };
}

/**
 * Stops the activation to ask a decision. What the costs paid so far triggered is noted now,
 * because these events are not scanned again (as in `continueResolution`).
 */
function pause(state: GameState, events: GameEvent[], decision: NewDecision): Result {
  return ok(setPending(collectTriggers(state, events), decision), events);
}

/** CR 602.2a: the ability goes on the stack first; then targets (CR 602.2b, 601.2c) and costs. */
export function beginActivate(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  abilityIndex: number,
): Result {
  const obj = state.objects[source];
  if (obj === undefined) return fail('That object is not in the game');
  const why = activationRefusal(state, seat, obj, abilityIndex);
  if (why !== null) return fail(why);
  const entry = activatedAbilitiesOf(state, obj).find((e) => e.abilityIndex === abilityIndex);
  if (entry === undefined) return fail('That object has no such activated ability');
  // D-135: the ability as it is paid for: amounts of life worked out; its mana is determined once X and the targets are known (`lockInCost`).
  const ability: StackAbility = workedOutAbility(state, seat, obj, entry.ability);

  // CR 602.5b: the ability as the object has it, by which its activation limits are kept.
  const key = limitKeyOf(entry.ability);
  const pushed = pushAbilityObject(state, { controller: seat, source, abilityIndex, ability });
  const casting: CastingContext = {
    seat,
    object: pushed.id,
    from: source,
    fromZone: obj.zone,
    stage: 'modes',
    totalCost: [],
    commanderTax: 0,
    activation: {
      source,
      abilityIndex,
      ability,
      x: 0,
      ...(key === undefined ? {} : { limitKey: key }),
    },
    snapshot: state,
  };
  return toActivationModes({ ...pushed.state, casting }, []);
}

/**
 * CR 602.2b, 601.2b, 700.2a (D-114): a modal ability's modes are chosen first, before X and the targets.
 * With exactly one legal choice the engine makes it; the legal actions never offer an ability with none.
 */
function toActivationModes(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  if (!casting || !activation) return fail('No activation is in progress');
  const modal = modalOfAbility(activation.ability);
  if (modal === null) return toActivationX(state, events);
  const ctx = { controller: casting.seat, source: activation.source, stackObject: casting.object };
  const before = casting.snapshot;
  const source = before.objects[activation.source];
  // CR 601.2h: a mode whose targets do not leave a cost the player can pay is not offered (a discount or a tax by the target).
  const sets = legalModeSets(state, modal, ctx).filter(
    (set) =>
      source === undefined ||
      activationCostRefusal(
        { state: before, seat: casting.seat, source, ability: activation.ability },
        activation.ability.xNotZero === true ? 1 : undefined,
        set,
      ) === null,
  );
  const only = sets[0];
  if (only === undefined) return fail('That ability has no legal choice of modes');
  if (sets.length === 1) {
    // CR 700.2 (Survivor's Med Kit): "Choose one that hasn't been chosen" remembers the modes this source chose, as activated.
    const chosen = rememberActivationModes(
      setChosenModes(state, casting.object, only),
      activation.source,
      modal,
      only,
    );
    events.push({
      kind: 'modesChosen',
      seat: casting.seat,
      source: casting.object,
      modes: only,
      automatic: true,
    });
    return toActivationX(chosen, events);
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'modes' } },
      modesDecision(
        state,
        casting.seat,
        casting.object,
        activation.source,
        'ability',
        modal,
        sets,
        ctx,
      ),
    ),
    events,
  );
}

/**
 * CR 700.2d: the modes an activated ability with `notRepeatedBySource` chose are remembered for its source ("Choose one that hasn't been chosen"), so the next activation of the
 * same permanent cannot choose them again. Any other modal ability remembers nothing.
 */
export function rememberActivationModes(
  state: GameState,
  source: ObjectId,
  modal: ModalText,
  modes: readonly number[],
): GameState {
  return modal.choose.notRepeatedBySource === true
    ? withModesChosen(state, source, modes, true)
    : state;
}

/** Keeps the chosen modes on the spell or ability on the stack (CR 700.2, D-114). */
export function setChosenModes(
  state: GameState,
  object: ObjectId,
  modes: readonly number[],
): GameState {
  const stack = state.objects[object]?.stack;
  return stack ? patchObject(state, object, { stack: { ...stack, chosenModes: modes } }) : state;
}

/** CR 602.2b, 601.2b: X is announced before the targets are chosen (D-103). */
export function toActivationX(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  if (!casting || !activation) return fail('No activation is in progress');
  const { seat } = casting;
  const ability = activation.ability;
  const perX = abilityXCost(ability.cost);
  if (!hasX(perX)) return toActivationTargets(state, events);
  // CR 107.3a, 202.3, 607.2a (Prototype Portal): "X is the mana value of that card": nobody announces it; it is that of the card the permanent exiled, read before the ability is
  // put on the stack (the legal actions checked that the cost can be paid for it).
  if (ability.xFromLinkedExile === true) {
    const linked = casting.snapshot.objects[activation.source];
    const fixed = linked === undefined ? null : linkedExileX(casting.snapshot, linked);
    if (fixed === null) return fail('No card is exiled with that permanent, so X has no value');
    return toActivationTargets(setX(state, fixed), events);
  }
  // The largest X the player could pay for the whole cost, asked of the state before the ability
  // went on the stack, as the legal actions do.
  const before = casting.snapshot;
  const obj = before.objects[activation.source];
  if (obj === undefined) return fail('The source is gone');
  // Issue 345 (CR 601.2b): an "X target ..." slot needs X legal targets, so no X larger than they are is offered.
  const slotCtx = { controller: seat, source: activation.source, stackObject: casting.object };
  const stackObject = state.objects[casting.object];
  const countLimit =
    stackObject === undefined
      ? Number.MAX_SAFE_INTEGER
      : maxTargetCountX(state, targetSpecsOf(state, stackObject), slotCtx);
  // CR 107.3a, 202.3, 602.2b (Osgir): "Exile an artifact card with mana value X from your graveyard" makes the X a mana value of such a card, so the cost is not payable for every X
  // below the largest: the mana is asked with the card left open, and the values on offer are those the whole cost can be paid for.
  const exactX = ability.cost.some((c) => c.kind === 'exileFromGraveyard' && c.filter.manaValueX);
  // CR 601.2f, 107.3a: the reductions apply to the total cost with X in it as generic mana.
  // With a discount or a tax by the target, an X is payable when some legal targets leave a cost that is.
  const check = { state: before, seat, source: obj, ability };
  const modes = stackObject?.stack?.chosenModes ?? [];
  const refusalAt = (x: number, openFilter: boolean) =>
    activationCostRefusal(check, x, modes.length === 0 ? undefined : modes, openFilter);
  const xs =
    stackObject === undefined ? null : payableActivationX(check, targetSpecsOf(state, stackObject));
  const paidX = xs === null ? null : [...xs];
  const max = Math.min(
    countLimit,
    paidX === null ? largestPayableX((x) => refusalAt(x, exactX) === null) : Math.max(0, ...paidX),
  );
  // CR 107.3a, 602.2b: "X can't be 0" (the legal actions offered the ability only when X = 1 can be paid).
  const least = ability.xNotZero === true ? 1 : 0;
  const values: number[] = (paidX ?? []).filter((x) => x >= least);
  if (paidX !== null && values.length === 0)
    return fail('No X leaves legal targets and a cost that can be paid');
  if (exactX && paidX === null) {
    for (let x = least; x <= max; x += 1) {
      if (refusalAt(x, false) === null) values.push(x);
    }
    if (values.length === 0) return fail('No card in your graveyard has a mana value X could be');
  }
  if (max === 0 && least === 0) return toActivationTargets(setX(state, 0), events);
  const info = sourceInfo(before, activation.source);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'x' } },
      {
        kind: 'chooseX',
        seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'ability',
        min: least,
        max: Math.max(max, least),
        ...(exactX || paidX !== null ? { values } : {}),
        perX,
      },
    ),
    events,
  );
}

/** Keeps the announced X on the ability on the stack and in the activation (CR 602.2b). */
export function setX(state: GameState, x: number): GameState {
  const casting = state.casting;
  if (!casting?.activation) return state;
  const stack = state.objects[casting.object]?.stack;
  const withStack = stack ? patchObject(state, casting.object, { stack: { ...stack, x } }) : state;
  return { ...withStack, casting: { ...casting, activation: { ...casting.activation, x } } };
}

/**
 * CR 602.2b, 601.2c: the targets of the ability being activated, if it has any; otherwise on to the
 * costs. Run once X is known (or when the cost has none).
 */
export function toActivationTargets(state: GameState, events: GameEvent[] = []): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  const object = casting === null ? undefined : state.objects[casting.object];
  if (!casting || !activation || object === undefined) return fail('No activation is in progress');
  // A modal ability has the targets of the modes chosen for it (CR 601.2c, 700.2c, D-114).
  // Issue 345: a slot of "X target ..." with X = 0 has no target to choose, as for a spell (D-386).
  // CR 107.3c, 602.2b (Endurance Bobblehead): "up to X target creatures you control, where X is the number of Bobbleheads you control as you activate this ability": X is what the
  // text says as the ability is activated, written as the bounds the slot has this time (none to X); with 0 the slot has no target to choose.
  const settled = withActivationAmounts(state, casting, activation, object);
  const specs = targetSpecsOf(settled, settled.objects[casting.object] ?? object).filter(
    (spec) => (spec.countX !== true || activation.x > 0) && !(spec.min === 0 && spec.max === 0),
  );
  return toActivationTargetsOf(settled, events, specs);
}

/** CR 107.3c, 602.2b: writes the number of targets of each `upToAmount` slot of the ability being activated into the ability on the stack and in the activation. */
function withActivationAmounts(
  state: GameState,
  casting: CastingContext,
  activation: ActivationContext,
  object: GameObject,
): GameState {
  const ability = activation.ability;
  if (!ability.targets?.some((spec) => spec.upToAmount !== undefined) || object.stack === null) {
    return state;
  }
  const ctx = { controller: casting.seat, source: activation.source };
  const fixed = {
    ...ability,
    targets: ability.targets.map((spec) => {
      if (spec.upToAmount === undefined) return spec;
      const { upToAmount, ...rest } = spec;
      return { ...rest, min: 0, max: Math.max(0, amountOf(state, upToAmount, ctx, [])) };
    }),
  };
  const withStack = patchObject(state, casting.object, {
    stack: { ...object.stack, ability: fixed },
  });
  return { ...withStack, casting: { ...casting, activation: { ...activation, ability: fixed } } };
}

function toActivationTargetsOf(
  state: GameState,
  events: GameEvent[],
  specs: readonly TargetSpec[],
): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  const object = casting === null ? undefined : state.objects[casting.object];
  if (!casting || !activation || object === undefined) return fail('No activation is in progress');
  if (specs.length === 0)
    return payCosts({ ...state, casting: { ...casting, stage: 'targets' } }, events);
  // CR 601.2c: the source of the ability is the permanent; the ability itself never targets itself.
  const ctx = { controller: casting.seat, source: activation.source, stackObject: casting.object };
  const modal = modalOfAbility(activation.ability);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'targets' } },
      {
        kind: 'targets',
        seat: casting.seat,
        source: casting.object,
        // D-425: a cost that depends on the targets: only the targets, and the choices of them, that can be paid for.
        ...affordableActivationSlots(
          casting,
          targetChoiceSpecs(
            state,
            // CR 601.2c, 602.2b (Mogg Assassin): a slot another player chooses is asked after the activator has chosen the others (`answerTargets`).
            specs.filter(
              (spec) =>
                spec.chosenByControllerOf === undefined &&
                spec.chosenByOpponentControlling !== true,
            ),
            ctx,
            modal === null ? undefined : specModes(modal, object.stack?.chosenModes ?? []),
            activation.x,
            // Kozilek, the Great Distortion (CR 202.3, 602.2b): "Discard a card with mana value X": only the spells the hand holds a card of the same mana value for are offered.
            discardMatchedTargets(casting.snapshot, casting, specs, {
              controller: casting.seat,
              source: activation.source,
            }),
          ),
        ),
      },
    ),
    events,
  );
}

/**
 * CR 601.2f, 602.2b: the total cost is determined once X is announced and the targets are chosen (D-425: a reduction that depends on the targets, "Equip abilities you activate
 * that target enchanted creature cost {3} less", applies once they are), from the state as it was when the activation began: its mana is locked in on the activation
 * (`ActivationContext.mana`) and the ability on the stack and in the activation shows it (`settledAbility`). Done once: an activation that has its mana is left as it is.
 */
export function lockInCost(state: GameState): GameState {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  const object = casting === null ? undefined : state.objects[casting.object];
  const stack = object?.stack ?? null;
  if (!casting || !activation || stack === null || activation.mana !== undefined) return state;
  const source = casting.snapshot.objects[activation.source];
  if (source === undefined) return state;
  const targets = stack.chosenTargets.flatMap((t) => (t.kind === 'object' ? [t.id] : []));
  const mana = abilityManaCost(
    casting.snapshot,
    casting.seat,
    source,
    activation.ability,
    activation.x,
    targets,
  );
  const ability = settledAbility(activation.ability, mana);
  const withStack = patchObject(state, casting.object, { stack: { ...stack, ability } });
  return { ...withStack, casting: { ...casting, activation: { ...activation, ability, mana } } };
}

/** The costs that need no mana and no choice, then mana (CR 601.2g-h), then the rest. */
export function payCosts(entering: GameState, events: GameEvent[]): Result {
  const state = lockInCost(entering);
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, activation, costs } = going;
  if (state.objects[activation.source] === undefined) return fail('The source is gone');
  const removedCount = removedByCost(state, activation.source, costs);
  const paid = payImmediateCosts(state, casting.seat, activation.source, costs, activation.x);
  events.push(...paid.events);
  if (removedCount !== null) paid.state = rememberCountersRemoved(paid.state, removedCount);
  if (paid.rolled !== undefined) paid.state = rememberDieRolled(paid.state, paid.rolled);
  if (costs.life > 0) paid.state = rememberLifePaid(paid.state, costs.life);
  if (costs.loyalty !== null && costs.loyalty < 0) {
    paid.state = rememberLoyaltyRemoved(paid.state, -costs.loyalty);
  }
  // CR 701.67a, 601.2h: the permanents tapped for a waterbend cost are chosen before the mana, so the mana comes from the sources still untapped.
  return payWaterbend(paid.state, events, payAfterImmediate);
}

/** The answer to the waterbend question (CR 701.67a): the caller checked it against the decision's candidates and count. */
export function answerWaterbend(state: GameState, objects: readonly ObjectId[]): Result {
  return answerWaterbendCost(state, objects, payAfterImmediate);
}

/** After the costs that need no choice and the permanents tapped for a waterbend cost: the permanents to tap, the mana, then the rest. */
function payAfterImmediate(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { costs } = going;
  // D-625 (CR 601.2h): the permanents to tap are chosen first when there is mana to pay too, so the mana comes from the sources still untapped.
  if (costs.tapPermanents !== null && costs.mana.length > 0) {
    return payTap(state, events, costs.tapPermanents);
  }
  if (costs.mana.length === 0) return payRest(state, events);
  return askMana(state, events);
}

/** The mana of the cost (CR 601.2g-h): a `payMana` decision for the player. */
function askMana(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, costs } = going;
  const next: GameState = {
    ...state,
    casting: { ...casting, stage: 'payment', totalCost: costs.mana },
  };
  return pause(next, events, {
    kind: 'payMana',
    seat: casting.seat,
    source: casting.object,
    totalCost: costs.mana,
    manaSources: payableSources(next, casting.seat),
  });
}

/** The mana is paid (CR 601.2h): the sacrifice comes next, if the cost has one. */
export function afterManaPaid(state: GameState, events: GameEvent[]): Result {
  return payRest(state, events);
}

/**
 * The costs that need a choice (CR 118.3): the creatures to tap for a crew cost, the permanents to tap, the permanents to
 * sacrifice, then the cards to discard.
 */
function payRest(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { costs } = going;
  if (costs.tapCreatures !== null) return payCrew(state, events, costs.tapCreatures);
  // D-625: with mana to pay the permanents were tapped before it.
  if (costs.tapPermanents !== null && costs.mana.length === 0) {
    return payTap(state, events, costs.tapPermanents);
  }
  // CR 701.26b, 601.2h: the permanents to untap are chosen once the mana is paid, so the creatures tapped for it are among them.
  if (costs.untapPermanents !== null) return payUntap(state, events, paySacrifice);
  return afterTaps(state, events);
}

/**
 * After the permanents to tap: the counters to remove from among permanents (Federation Fleet group D, CR 118.3, 122.1), then the blight, then the sacrifice.
 */
function afterTaps(state: GameState, events: GameEvent[]): Result {
  return payRemoveCounters(state, events, (paid, more) => payBlight(paid, more, paySacrifice));
}

/**
 * The tap cost (D-133, CR 118.3): the activating player taps `count` untapped permanents they control that match, before the
 * sacrifice and the discard. With exactly as many candidates the engine taps them (and says so); otherwise a
 * `choosePermanent` decision with `purpose: 'tap'` asks, and cancel rewinds the activation (CR 733).
 */
function payTap(
  state: GameState,
  events: GameEvent[],
  tap: { readonly filter: ObjectFilter; readonly count: number },
): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, activation } = going;
  const legal = tapCandidates(state, casting.seat, activation.source, tap.filter);
  if (legal.length < tap.count) return fail('You cannot tap enough permanents');
  // CR 107.3a: "Tap X untapped creatures you control" with X = 0 taps nothing and asks nothing.
  if (tap.count === 0) return tapChosen(state, events, [], true);
  if (legal.length === tap.count) return tapChosen(state, events, legal, true);
  return pause({ ...state, casting: { ...casting, stage: 'tap' } }, events, {
    kind: 'choosePermanent',
    seat: casting.seat,
    source: casting.object,
    purpose: 'tap',
    min: tap.count,
    max: tap.count,
    legal,
    forCost: true,
  });
}

/** Taps the chosen permanents (CR 701.26a), then the cost goes on with the sacrifice. */
function tapChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No activation is in progress');
  const going = inProgress(state);
  let next = state;
  if (chosen.length > 0) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: chosen,
      purpose: 'tap',
      automatic,
    });
  }
  // CR 702.184a, 608.2h: the power each creature has as it is tapped, which the ability reads when it resolves ("equal to the tapped creature's power").
  let tappedPower = 0;
  next = unmaskBeforeTap(next, chosen, events);
  for (const id of chosen) {
    const creature = next.objects[id];
    if (creature !== undefined) tappedPower += Math.max(0, derive(next, creature).power ?? 0);
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: casting.seat });
  }
  next = rememberTappedPower(next, tappedPower);
  // D-625: the mana is paid after the permanents are tapped when the cost has both; otherwise the sacrifice comes next.
  if ((going?.costs.mana.length ?? 0) > 0) return askMana(next, events);
  return afterTaps(next, events);
}

/** The answer to the tap question of a cost; the caller checked it against the decision's candidates and count. */
export function answerTapCost(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.activation == null || state.casting.stage !== 'tap') {
    return fail('No permanents are being chosen to tap for a cost');
  }
  return tapChosen({ ...state, pending: null }, [], chosen, false);
}

/** Remembers the power of the permanents tapped to pay the ability's cost, for `tappedAsCostPower` (CR 702.184a). */
function rememberTappedPower(state: GameState, power: number): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, {
    stack: { ...stack, tappedPowerAsCost: (stack.tappedPowerAsCost ?? 0) + power },
  });
}

/** How many counters the cost "Remove all charge counters from this artifact" takes off the source (CR 122.1), counted before they come off; null when the cost has no such part. */
function removedByCost(state: GameState, source: ObjectId, costs: CostBreakdown): number | null {
  if (costs.removeAll.length === 0) return null;
  const obj = state.objects[source];
  return costs.removeAll.reduce((sum, counter) => sum + (obj?.counters[counter] ?? 0), 0);
}

/** Remembers how many counters the cost removed, for `countersRemovedAsCost` (CR 602.2b, 608.2h). */
function rememberCountersRemoved(state: GameState, count: number): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, { stack: { ...stack, countersRemovedAsCost: count } });
}

/** Remembers the result of the die the cost rolled, for `dieResult` (Clay Golem, CR 706.2, 602.2b, 608.2h). */
function rememberDieRolled(state: GameState, result: number): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, { stack: { ...stack, dieRolledAsCost: result } });
}

/** Remembers the life the ability's cost paid, for the trigger `activatesAbility` with `lifePaidAsCost` (CR 118.3, 119.4, 602.2b). */
function rememberLifePaid(state: GameState, life: number): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, { stack: { ...stack, lifePaidAsCost: life } });
}

/** Remembers the loyalty counters the ability's total cost removed, for the trigger `activatesAbility` with `loyaltyRemovedAsCost` (CR 606.4, 606.5). */
function rememberLoyaltyRemoved(state: GameState, count: number): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, { stack: { ...stack, loyaltyRemovedAsCost: count } });
}

/** Remembers the permanents sacrificed to pay the ability's cost, for `sacrificedCost` (D-133). */
function rememberSacrificed(state: GameState, ids: readonly ObjectId[]): GameState {
  const object = state.casting?.object;
  const stack = object === undefined ? undefined : state.objects[object]?.stack;
  if (object === undefined || stack == null) return state;
  return patchObject(state, object, {
    stack: { ...stack, sacrificedAsCost: [...(stack.sacrificedAsCost ?? []), ...ids] },
  });
}

/**
 * The sacrifice cost (CR 701.21, 118.3), after the permanents were tapped, if the cost has one: "this" is sacrificed at
 * once; "a creature" (or "two artifacts") is chosen by the activating player with a `choosePermanent` decision unless
 * exactly as many qualify as are needed.
 */
function paySacrifice(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, activation, costs } = going;
  const seat = casting.seat;
  // D-488: "Sacrifice X creatures" with X = 0 sacrifices nothing.
  if (costs.sacrifice === null || costs.sacrificeCount === 0) {
    return payBounce(state, events, payDiscard);
  }
  // CR 701.21a, 118.3: "Sacrifice ~ and a legendary artifact": the source and a different permanent for each other part, sacrificed together.
  if (costs.sacrifice === 'this' && costs.sacrificeAlongside.length > 0) {
    const groups = sacrificeGroups(state, seat, activation.source, costs);
    const sets = distinctAssignments(groups);
    const [only] = sets;
    if (only === undefined)
      return fail('You do not control permanents to sacrifice for every part');
    if (sets.length === 1)
      return sacrificeChosen(state, events, [activation.source, ...only], true);
    return pause({ ...state, casting: { ...casting, stage: 'sacrifice' } }, events, {
      kind: 'choosePermanent',
      seat,
      source: casting.object,
      purpose: 'sacrifice',
      min: groups.length,
      max: groups.length,
      legal: [...new Set(groups.flat())],
      forCost: true,
      groups,
    });
  }
  if (costs.sacrifice === 'this') {
    const done = sacrificePermanent(state, activation.source, seat);
    if (done === null) return fail('The permanent you must sacrifice is gone');
    return payBounce(
      rememberSacrificed(done.state, [activation.source]),
      [...events, ...done.events],
      payDiscard,
    );
  }
  // CR 701.21a, 118.3: "Sacrifice a Swamp and a Forest": a different permanent for each part.
  if (costs.sacrificeAlongside.length > 0) {
    const groups = sacrificeGroups(state, seat, activation.source, costs);
    const sets = distinctAssignments(groups);
    const [only] = sets;
    if (only === undefined)
      return fail('You do not control permanents to sacrifice for every part');
    if (sets.length === 1) return sacrificeChosen(state, events, only, true);
    return pause({ ...state, casting: { ...casting, stage: 'sacrifice' } }, events, {
      kind: 'choosePermanent',
      seat,
      source: casting.object,
      purpose: 'sacrifice',
      min: groups.length,
      max: groups.length,
      legal: [...new Set(groups.flat())],
      forCost: true,
      groups,
    });
  }
  const legal = sacrificeCandidates(state, seat, activation.source, costs.sacrifice);
  if (legal.length < costs.sacrificeCount) {
    return fail(
      legal.length === 0 ? 'You have nothing to sacrifice' : 'You do not have enough to sacrifice',
    );
  }
  // CR 201.2 (Transmutation Font): "Sacrifice three artifact tokens with different names": the answer holds no two names alike, so the choice carries each candidate's name.
  if (costs.sacrificeDifferentNames) {
    const distinctNames = namesOf(state, legal);
    if (new Set(Object.values(distinctNames)).size < costs.sacrificeCount) {
      return fail('You do not control enough permanents with different names to sacrifice');
    }
    if (legal.length === costs.sacrificeCount) return sacrificeChosen(state, events, legal, true);
    return pause({ ...state, casting: { ...casting, stage: 'sacrifice' } }, events, {
      kind: 'choosePermanent',
      seat,
      source: casting.object,
      purpose: 'sacrifice',
      min: costs.sacrificeCount,
      max: costs.sacrificeCount,
      legal,
      forCost: true,
      distinctNames,
    });
  }
  // D-583 (CR 602.2b, 701.21a): "Sacrifice one or more artifacts" asks for one to all of them, and nothing is asked when only one qualifies.
  if (legal.length === costs.sacrificeCount) return sacrificeChosen(state, events, legal, true);
  return pause({ ...state, casting: { ...casting, stage: 'sacrifice' } }, events, {
    kind: 'choosePermanent',
    seat,
    source: casting.object,
    purpose: 'sacrifice',
    min: costs.sacrificeCount,
    max: costs.sacrificeAny ? legal.length : costs.sacrificeCount,
    legal,
    forCost: true,
  });
}

/**
 * The crew cost (CR 702.122a): the activating player chooses untapped creatures they control, other
 * than the Vehicle, with total power N or greater, and they are tapped. With one candidate left the
 * engine chooses (and says so); otherwise a `choosePermanent` decision with `purpose: 'crew'` asks,
 * and cancel rewinds the activation (CR 733).
 */
function payCrew(state: GameState, events: GameEvent[], needed: number): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, activation } = going;
  const legal = crewCandidates(state, casting.seat, activation.source);
  if (totalPower(state, legal) < needed) return fail('You cannot crew: not enough total power');
  if (legal.length === 1) return crewChosen(state, events, legal, true);
  const powers: Record<ObjectId, number> = {};
  for (const id of legal) powers[id] = crewPowerOf(state, id);
  return pause({ ...state, casting: { ...casting, stage: 'crew' } }, events, {
    kind: 'choosePermanent',
    seat: casting.seat,
    source: casting.object,
    purpose: 'crew',
    min: 1,
    max: legal.length,
    legal,
    forCost: true,
    minTotalPower: needed,
    powers,
  });
}

/** Taps the chosen creatures (CR 702.122b: they "crew" the Vehicle), then the ability is activated. */
function crewChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No activation is in progress');
  let next = state;
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: chosen,
    purpose: 'crew',
    automatic,
  });
  next = unmaskBeforeTap(next, chosen, events);
  for (const id of chosen) {
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: casting.seat });
  }
  return finishActivation(next, events);
}

/**
 * The answer to the crew question of a cost. The caller checked it against the decision's legal
 * creatures; the total power is checked here, against the state the creatures are tapped in.
 */
export function answerCrewCost(state: GameState, chosen: readonly ObjectId[]): Result {
  const needed =
    state.casting?.activation == null
      ? null
      : activationCosts(state.casting.activation)?.tapCreatures;
  if (needed == null || state.casting?.stage !== 'crew') {
    return fail('No creatures are being chosen for a crew cost');
  }
  if (totalPower(state, chosen) < needed) {
    return fail('Those creatures do not have enough total power to crew');
  }
  return crewChosen({ ...state, pending: null }, [], chosen, false);
}

function sacrificeChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No activation is in progress');
  let next = state;
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: chosen,
    purpose: 'sacrifice',
    automatic,
  });
  // D-283 (CR 603.10a): permanents sacrificed together as one cost keep the last-known information recorded before the first leaves.
  next = recordObjectsTogether(next, chosen);
  for (const id of chosen) {
    const done = sacrificePermanent(next, id, casting.seat, chosen.length > 1);
    if (done === null) return fail('That permanent cannot be sacrificed');
    next = done.state;
    events.push(...done.events);
  }
  return payBounce(rememberSacrificed(next, chosen), events, payDiscard);
}

/**
 * The discard cost (CR 701.9, 118.8; D-095): with exactly as many cards in hand as asked the engine
 * discards them all; with more, a `chooseCards` decision with `forCost` asks the activating player,
 * and `cancel` rewinds the activation (CR 733).
 */
function payDiscard(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, costs } = going;
  // D-626 (CR 701.9): "Discard your hand" discards every card of it, none chosen; an empty hand pays it with nothing to discard.
  if (costs.discardHand) {
    const all = [...(state.seats[casting.seat]?.hand ?? [])];
    return all.length === 0 ? payExileCards(state, events) : discardChosen(state, events, all);
  }
  if (costs.discard === 0) return payExileCards(state, events);
  // The activation is an object on the stack whose `source` is the permanent with the ability (D-207: "another card named ~" is that permanent's name).
  const source = state.objects[casting.object]?.stack?.source ?? casting.object;
  // Kozilek, the Great Distortion (CR 202.3, 602.2b): the card discarded has the mana value of the spell the first target slot chose.
  const aimed = state.objects[casting.object]?.stack?.chosenTargets.find(
    (t) => t.kind === 'object',
  );
  const hand = discardCandidates(
    state,
    casting.seat,
    source,
    costs.discardOf,
    costs.discardOf?.manaValueOfTarget === true && aimed?.kind === 'object'
      ? (statOf(state, aimed.id, 'manaValue') ?? undefined)
      : undefined,
  );
  if (hand.length < costs.discard) return fail('You do not have enough cards to discard');
  if (hand.length === costs.discard) return discardChosen(state, events, hand);
  return pause(
    { ...state, casting: { ...casting, stage: 'discard' } },
    events,
    discardCostDecision(casting.seat, casting.object, hand, costs.discard, true),
  );
}

function discardChosen(state: GameState, events: GameEvent[], chosen: readonly ObjectId[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No activation is in progress');
  const moved = discardObjects(state, casting.seat, chosen);
  if (moved === null) return fail('Those cards cannot be discarded');
  // CR 602.2b, 701.9a: the ability remembers the cards its cost discarded (as they are now, in the graveyard or in exile), which "if the discarded card was ..." reads.
  const landed = moved.events.flatMap((e) =>
    e.kind === 'discarded' && e.to !== null ? [e.to] : [],
  );
  const stack = moved.state.objects[casting.object]?.stack;
  const next =
    stack == null || landed.length === 0
      ? moved.state
      : patchObject(moved.state, casting.object, {
          stack: { ...stack, discardedAsCost: [...(stack.discardedAsCost ?? []), ...landed] },
        });
  return payExileCards(next, [...events, ...moved.events]);
}

/**
 * The exile cost (CR 118.3, 400.7; D-232): "Exile two creature cards from your graveyard". With exactly as many matching cards as asked the engine exiles them; with more, a
 * `chooseCards` decision with `forCost` asks the activating player, and `cancel` rewinds the activation (CR 733). The cards as they are in exile are remembered by the ability.
 */
function payExileCards(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, costs } = going;
  // Issue 102 (CR 107.3a): an X of 0 exiles nothing.
  if (costs.exileCards === null || costs.exileCards.count === 0) {
    return payLinkedExile(state, events);
  }
  const source = state.objects[casting.object]?.stack?.source ?? casting.object;
  const legal = exileCostCandidates(
    state,
    casting.seat,
    source,
    costs.exileCards.filter,
    // CR 107.3a, 202.3: "with mana value X" is the X announced for the ability.
    casting.activation?.x ?? 0,
    costs.exileCards.zone,
    costs.exileCards.single === true ? costs.exileCards.count : undefined,
  );
  if (legal.length < costs.exileCards.count) {
    return fail(`You do not have enough cards in your ${costs.exileCards.zone} to exile`);
  }
  if (legal.length === costs.exileCards.count) return exileCardsChosen(state, events, legal);
  return pause(
    { ...state, casting: { ...casting, stage: 'exile' } },
    events,
    activationExileDecision(
      casting.seat,
      casting.object,
      legal,
      costs.exileCards.count,
      costs.exileCards.zone,
      costs.exileCards.single === true ? graveyardOwners(state, legal) : undefined,
    ),
  );
}

function exileCardsChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
): Result {
  const casting = state.casting;
  if (!casting) return fail('No activation is in progress');
  const moved = exileChosen(state, chosen, inProgress(state)?.costs.exileCards?.zone);
  if (moved === null) return fail('Those cards cannot be exiled');
  const stack = moved.state.objects[casting.object]?.stack;
  let next =
    stack == null
      ? moved.state
      : patchObject(moved.state, casting.object, {
          // CR 400.7: the cards as they are in exile are what `exiledAsCost` (the cards "exiled this way") and `moved` ("the exiled card", Osgir) name in the effect.
          stack: { ...stack, exiledAsCost: moved.exiled, movedBefore: moved.exiled },
        });
  // CR 607.2a (Ludevic, Necrogenius): "a creature card exiled with it" names the cards the cost exiled; the permanent the ability belongs to remembers them.
  const owner = next.objects[stack?.source ?? casting.object];
  if (inProgress(state)?.costs.exileCards?.linked === true && owner?.zone === 'battlefield') {
    next = patchObject(next, owner.id, {
      linkedExile: [...(owner.linkedExile ?? []), ...moved.exiled],
    });
  }
  return payLinkedExile(next, [...events, ...moved.events]);
}

/**
 * The cost "Put a creature card exiled with ~ into its owner's graveyard" (CR 607.2a, 118.3, 400.7): with one card that can be chosen the engine puts it, with more a `chooseCards`
 * decision with `forCost` asks the activating player, and `cancel` rewinds the activation (CR 733).
 */
function payLinkedExile(state: GameState, events: GameEvent[]): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, costs } = going;
  if (costs.linkedExile === null) return finishActivation(state, events);
  const source = state.objects[casting.object]?.stack?.source ?? casting.object;
  const legal = costs.linkedExileOpponents
    ? opponentExileCandidates(state, casting.seat, source, costs.linkedExile)
    : linkedExileCandidates(state, source, costs.linkedExile);
  if (legal.length === 0) {
    return fail(
      costs.linkedExileOpponents
        ? 'No card an opponent owns can be put into its owner’s graveyard from exile'
        : 'No card exiled with this permanent can be put into a graveyard',
    );
  }
  if (legal.length === 1) return linkedExileChosen(state, events, legal);
  return pause(
    { ...state, casting: { ...casting, stage: 'linkedExile' } },
    events,
    activationLinkedExileDecision(casting.seat, casting.object, legal, costs.linkedExileOpponents),
  );
}

function linkedExileChosen(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
): Result {
  const moved = linkedExileToGraveyard(state, chosen);
  if (moved === null) return fail('That card cannot be put into a graveyard');
  return finishActivation(moved.state, [...events, ...moved.events]);
}

/** The answer to the exile question of a cost; the caller checked it against the decision. */
export function answerExileCost(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.activation != null && state.casting.stage === 'linkedExile') {
    return linkedExileChosen({ ...state, pending: null }, [], chosen);
  }
  if (state.casting?.activation == null || state.casting.stage !== 'exile') {
    return fail('No cards are being chosen to exile for a cost');
  }
  return exileCardsChosen({ ...state, pending: null }, [], chosen);
}

/** The answer to the discard question of a cost; the caller checked it against the decision. */
export function answerDiscardCost(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.activation == null || state.casting.stage !== 'discard') {
    return fail('No discard is being chosen for a cost');
  }
  return discardChosen({ ...state, pending: null }, [], chosen);
}

/** The answer to the sacrifice question of a cost; the caller checked it against the decision. */
export function answerSacrificeCost(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.activation == null || state.casting.stage !== 'sacrifice') {
    return fail('No sacrifice is being chosen for a cost');
  }
  // "Sacrifice ~ and a legendary artifact": the answer names the other parts; the source goes with them.
  const costs = activationCosts(state.casting.activation);
  const withSource =
    costs?.sacrifice === 'this' ? [state.casting.activation.source, ...chosen] : chosen;
  return sacrificeChosen({ ...state, pending: null }, [], withSource, false);
}

/** The answer to the question of an untap cost (CR 701.26b): the permanents are untapped, then the sacrifice comes next. */
export function answerUntapCost(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerUntapPermanentsCost(state, chosen, paySacrifice);
}

/** The answer to the question of a blight cost (D-407, CR 701.68a): the creature gets the counters, then the sacrifice comes next. */
export function answerBlight(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerBlightCost(state, chosen, paySacrifice);
}

/** The answer to the question of a cost that removes counters from among permanents (CR 118.3, 122.1): one counter comes off, then the rest of the cost goes on. */
export function answerRemoveCounters(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerRemoveCountersCost(state, chosen, (paid, events) =>
    payBlight(paid, events, paySacrifice),
  );
}

/** The answer to the question of a cost that removes counters of any kind (Gavel of the Righteous, Moxite Refinery): the counter the player picked comes off, then the rest of the cost goes on. */
export function answerRemoveCountersKind(state: GameState, option: string): Result {
  return answerRemoveCountersPick(state, option, (paid, events) =>
    payBlight(paid, events, paySacrifice),
  );
}

/** The answer to the question of a cost that returns permanents to their owners' hands (D-139); the discard comes next. */
export function answerReturnCost(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerBounceCost(state, chosen, payDiscard);
}

/** The owner's answer to CR 903.9b for a commander that such a cost returns, then the rest of the cost (D-139). */
export function answerReturnCommander(
  state: GameState,
  object: ObjectId,
  toCommandZone: boolean,
): Result | null {
  return answerBounceCommander(state, object, toCommandZone, payDiscard);
}

/** Whether the ability on the stack has a creature `seat` controls among its targets (CR 115.1, 602.2b), read now, as the activation is finished. */
function targetsOwnCreature(
  state: GameState,
  stackObject: ObjectId,
  seat: SeatId,
  source: ObjectId,
): boolean {
  return (state.objects[stackObject]?.stack?.chosenTargets ?? []).some((t) => {
    const target = t.kind === 'object' ? state.objects[t.id] : undefined;
    return (
      target !== undefined &&
      matchesFilter(
        state,
        target,
        { zone: 'battlefield', types: ['creature'], controller: 'you' },
        { controller: seat, source },
      )
    );
  });
}

/** CR 602.2b, 601.2i: the ability is activated; its controller receives priority (CR 117.3c). */
function finishActivation(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  if (!casting || !activation) return fail('No activation is in progress');
  // CR 602.2b, 601.2c: the targets became targets as they were chosen.
  events.push(...becameTargetEvents(state, casting.object, casting.seat));
  // CR 700.13 (D-464): activating an ability that targets an opponent, what they control or a card in their graveyard is committing a crime.
  events.push(...crimeEvents(state, casting.object, casting.seat));
  const announced = state.objects[casting.object]?.stack?.x;
  events.push({
    kind: 'abilityActivated',
    seat: casting.seat,
    source: activation.source,
    abilityIndex: activation.abilityIndex,
    stackObject: casting.object,
    ...(announced == null ? {} : { x: announced }),
    // CR 113.6: read before the cost moved the source (a sacrificed permanent is still "a permanent" the ability of which was activated).
    ...(casting.fromZone === 'battlefield' ? { fromBattlefield: true as const } : {}),
  });
  const logged = withArtifactActivation(state, casting.seat, state.objects[activation.source]);
  const artifactActivated = logged.turnLog.artifactActivated;
  const next: GameState = {
    ...state,
    casting: null,
    pending: null,
    // D-139: "Activate only once each turn" reads this.
    turnLog: {
      ...state.turnLog,
      // Tezzeret (issue 128): this activation is of an artifact's ability, for "the first activated ability of an artifact you activate each turn".
      ...(artifactActivated === undefined ? {} : { artifactActivated }),
      activated: [
        ...state.turnLog.activated,
        {
          object: activation.source,
          abilityIndex: activation.abilityIndex,
          // CR 602.5b: the ability, for its limits ("Activate only once each turn").
          ...(activation.limitKey === undefined ? {} : { ability: activation.limitKey }),
          // Dragon Whelp (CR 602.2, 608.2c): counted for "activated four or more times this turn".
          ...(readsActivationCount(activation.ability)
            ? { counted: resolutionKey(activation.ability) }
            : {}),
          // CR 606.3 (D-200): a loyalty ability of this permanent was activated this turn.
          ...(isLoyaltyAbility(activation.ability.cost)
            ? { loyalty: true as const, activator: casting.seat }
            : {}),
          // Issue 159: "activated an ability of a card in a graveyard this turn": the card was in a graveyard as the ability was activated (`casting.fromZone`, read
          // before the cost moved it).
          ...(casting.fromZone === 'graveyard' ? { fromGraveyard: casting.seat } : {}),
          ...(activation.ability.kind === 'activated' && activation.ability.equip === true
            ? { equip: casting.seat }
            : {}),
          // CR 602.2b (Professor Hojo): the first ability activated this turn that targets a creature its activator controls.
          ...(targetsOwnCreature(state, casting.object, casting.seat, activation.source)
            ? { targetedOwnCreature: casting.seat }
            : {}),
        },
      ],
    },
    turn: { ...state.turn, passedInSuccession: [] },
  };
  // CR 702.177a (issue 345): an exhaust ability that has been activated cannot be again; the source may be gone (sacrificed for the cost), and then there is nothing to mark.
  const source = next.objects[activation.source];
  const marked =
    activation.ability.exhaust === true && source !== undefined && activation.limitKey !== undefined
      ? patchObject(next, source.id, {
          exhaustUsed: [...(source.exhaustUsed ?? []), activation.limitKey],
        })
      : next;
  const granted = grantPriority(marked, casting.seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}
