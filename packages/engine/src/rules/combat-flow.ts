/**
 * Combat steps as they run in a turn (CR 506-511): the turn-based action at the start of each
 * combat step, and the answers to the combat decisions. The step order lives in flow.ts.
 *
 * The cost of attacking (CR 508.1h, D-125): a declaration that a tax covers asks for the mana first (`payMana`
 * with purpose 'attackTax'); the attackers are declared when it is paid and the declaration is asked again when it
 * is taken back.
 *
 * Skipping (CR 508.8): with no attackers declared, the declare blockers and combat damage steps are
 * skipped; the other combat steps still give priority (CR 508.2, 511.1).
 */

import type { ObjectId, SeatId } from '../ids';
import type { AttackTarget, DamageAssignment, DamageChoice } from '../state/combat-types';
import type { DamageResume, NewDecision, PendingDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getObject, seatsInOrder, turnOrderRank } from '../state/ops';
import type { GameState, StepId } from '../state/types';
import {
  attackCostsFor,
  attackTaxSymbols,
  firstTaxSource,
  withAttackersTapped,
} from './attack-tax';
import { requiredAttackersOf } from './block-requirements';
import { blockCostFor, blockTaxes, blockTaxSymbols } from './block-tax';
import {
  beginFirstStrikeStep,
  buildDamagePlan,
  type DamageStep,
  dealCombatDamage,
  declareAttackers,
  declareBlockers,
  needsFirstStrikeStep,
  validateAssignments,
} from './combat';
import {
  attackCandidates,
  blockCandidates,
  blockNeedsOf,
  exactlyOneBlocker,
  minBlockersOf,
  mustAttackWithOne,
  requiredAttackers,
  validateAttacks,
  validateBlocks,
} from './combat-legality';
import { attackLimitsAgainst, blockersLeft, combatCreatureLimit } from './combat-limits';
import { blocksChooserOf } from './control-blocks';
import { askingFlow } from './damage-order';
import { attackerDefender } from './defending';
import { applyEnlists, enlistCandidates, hasEnlist, tapEnlisted } from './enlist';
import { applyExerts, canExert, type ExertAttack } from './exert';
import { applyPaymentPlan, payableSources, planFor } from './mana-engine';
import { turnUpMasked } from './masked';
import { type ManualTap, payByTapping } from './pay-manual';
import { grantPriority, type Outcome } from './priority';
import { blockLimitOf, hasRestriction } from './restrictions';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';

/**
 * The players who declare blockers (CR 509.1, 508.5): the distinct defending players of the attackers still on the battlefield, in turn order from
 * the active player (CR 101.4). A player who has left the game is skipped.
 */
export function defendingSeats(state: GameState): SeatId[] {
  const live = (state.combat?.attackers ?? []).filter(
    (a) => state.objects[a.object]?.zone === 'battlefield',
  );
  const defenders = new Set<SeatId>();
  for (const a of live) {
    const seat = attackerDefender(state, a);
    if (seat !== null && state.seats[seat]?.hasLost !== true) defenders.add(seat);
  }
  return seatsInOrder(state, state.turn.activeSeat).filter((seat) => defenders.has(seat));
}

/** The step that follows `step` within the combat phase, or null to use the ordinary order. */
export function nextCombatStep(state: GameState, step: StepId): StepId | null {
  switch (step) {
    case 'declareAttackers':
      // CR 508.8: no attackers means no declare blockers or combat damage step.
      return (state.combat?.attackers.length ?? 0) > 0 ? 'declareBlockers' : 'endOfCombat';
    case 'declareBlockers':
      return needsFirstStrikeStep(state) ? 'firstStrikeDamage' : 'combatDamage';
    case 'firstStrikeDamage':
      return 'combatDamage';
    case 'combatDamage':
      return 'endOfCombat';
    default:
      return null;
  }
}

type AttackersDecision = Extract<NewDecision, { kind: 'declareAttackers' }>;

/**
 * The declare attackers question for `seat` (CR 508.1): who can attack what, who must, and what attacking costs
 * (D-125). Null when no creature can attack.
 *
 * "You choose which creatures attack this turn" (Master Warcraft, `controlAttacks`, CR 508.1): when another player chooses (`TurnLog.attacksChosenBy`, not one who has left the game,
 * CR 800.4a), the question is the same, read for the creatures of `seat`, and is asked of that player (`attackingPlayer` names `seat`).
 */
export function declareAttackersDecision(state: GameState, seat: SeatId): AttackersDecision | null {
  const own = attackersQuestion(state, seat);
  const chooser = state.turnLog.attacksChosenBy;
  if (own === null || chooser === undefined || chooser === seat) return own;
  if (state.seats[chooser]?.hasLost === true) return own;
  return { ...own, seat: chooser, attackingPlayer: seat };
}

/** The declare attackers question of the player whose creatures attack, asked of them (CR 508.1). */
function attackersQuestion(state: GameState, seat: SeatId): AttackersDecision | null {
  const candidates = attackCandidates(state, seat);
  if (candidates.length === 0) return null;
  const attackBarred = barredAlone(
    state,
    candidates.map((c) => c.attacker),
    'cantAttackAlone',
  );
  const attackCosts = attackCostsFor(state, seat, candidates);
  const limitsAgainst = attackLimitsAgainst(state);
  return {
    kind: 'declareAttackers',
    seat,
    candidates,
    mustAttack: requiredAttackers(state, candidates),
    // CR 508.1d (Seeker of Slaanesh): the player must declare at least one attacker.
    ...(mustAttackWithOne(state, seat, candidates) ? { mustAttackWithOne: true as const } : {}),
    // CR 506.5, 508.1a: "~ can't attack alone".
    ...(attackBarred.length === 0 ? {} : { cantAttackAlone: attackBarred }),
    ...(combatCreatureLimit(state, 'attack') === null
      ? {}
      : { maxAttackers: combatCreatureLimit(state, 'attack') as number }),
    ...(limitsAgainst.length === 0
      ? {}
      : {
          attackLimits: limitsAgainst,
        }),
    ...(attackCosts.length === 0 ? {} : { attackCosts }),
  };
}

/** The turn-based action of a combat step; null for steps that are not combat steps. */
export function beginCombatStep(
  state: GameState,
  step: StepId,
  stepEvents: readonly GameEvent[] = [],
): Outcome | null {
  const active = state.turn.activeSeat;
  switch (step) {
    case 'beginningOfCombat':
      return null;
    case 'declareAttackers': {
      const decision = declareAttackersDecision(state, active);
      if (decision === null) {
        return grantPriority({ ...state, combat: null }, active, stepEvents);
      }
      return { state: setPending(state, decision), events: [] };
    }
    case 'declareBlockers':
      return askBlockers(state, stepEvents);
    case 'firstStrikeDamage':
      return runDamageStep(beginFirstStrikeStep(state), 'firstStrike');
    case 'combatDamage':
      return runDamageStep(state, 'regular');
    default:
      return null;
  }
}

/**
 * The declare blockers question for the first defending player who has not declared yet (CR 509.1, in turn order from the active player). A defender with
 * no creature that can block declares nothing (CR 509.1h: the declaration is an event with no blockers; `unblockedAttackBatch` reads it). Priority goes
 * to the active player (CR 509.2) when every defender has declared. With one defender this is the whole step; with several, the declarations of all of
 * them are reported together as the last one is made, because the blockers are declared simultaneously (CR 509.1g).
 */
function askBlockers(state: GameState, prior: readonly GameEvent[]): Outcome {
  const active = state.turn.activeSeat;
  const defenders = defendingSeats(state);
  if (defenders.length <= 1) {
    const defender = defenders[0];
    const candidates = defender === undefined ? [] : blockCandidatesWithRules(state, defender);
    if (defender === undefined || candidates.length === 0) {
      const none: GameEvent[] =
        defender === undefined || state.combat === null
          ? []
          : [{ kind: 'blockersDeclared', seat: defender, blocks: [] }];
      return grantPriority(state, active, [...prior, ...none]);
    }
    return { state: setPending(state, blockDecision(state, defender, candidates)), events: [] };
  }
  let current = state;
  for (const defender of defenders) {
    if ((current.combat?.blockersDeclaredBy ?? []).includes(defender)) continue;
    const candidates = blockCandidatesWithRules(current, defender);
    if (candidates.length > 0) {
      return {
        state: setPending(current, blockDecision(current, defender, candidates)),
        events: [],
      };
    }
    current = withDeclaredBy(current, defender);
  }
  const declarations = blockersDeclaredEvents(current, defenders);
  const granted = grantPriority(current, active, [...prior, ...declarations]);
  return { state: granted.state, events: [...declarations, ...granted.events] };
}

/**
 * The declare blockers step goes on after a defending player left the game while they were declaring (CR 802.4, 800.4a): the defending players still in
 * the game who have not declared yet are asked in turn order, or priority goes to the active player when none is left.
 */
export function resumeBlockers(state: GameState): Outcome {
  return askBlockers(state, []);
}

function withDeclaredBy(state: GameState, seat: SeatId): GameState {
  const combat = state.combat;
  if (combat === null) return state;
  const done = combat.blockersDeclaredBy ?? [];
  return done.includes(seat)
    ? state
    : { ...state, combat: { ...combat, blockersDeclaredBy: [...done, seat] } };
}

/** One `blockersDeclared` for each defender, with the blocks of the creatures it attacks (CR 509.1g). */
function blockersDeclaredEvents(state: GameState, defenders: readonly SeatId[]): GameEvent[] {
  const combat = state.combat;
  if (combat === null) return [];
  return defenders.map((seat) => ({
    kind: 'blockersDeclared' as const,
    seat,
    blocks: combat.blocks.filter((b) => {
      const attacker = combat.attackers.find((a) => a.object === b.attacker);
      return attacker !== undefined && attackerDefender(state, attacker) === seat;
    }),
  }));
}

/**
 * What follows a declaration `declared` made by `seat` (CR 509.1, 509.2). With one defender priority goes to the active player. With several, the next
 * defender is asked, or, when `seat` was the last, priority goes to the active player and the declarations of all defenders are reported (their events
 * replace the one of `declared`). `lead` are the events of the answer that led here (a payment), which come first.
 */
function afterDeclaration(
  declared: { state: GameState; events: GameEvent[] },
  seat: SeatId,
  lead: readonly GameEvent[],
): Result {
  const active = declared.state.turn.activeSeat;
  if (defendingSeats(declared.state).length <= 1) {
    const granted = grantPriority(declared.state, active, declared.events); // CR 509.2
    return ok(granted.state, [...lead, ...declared.events, ...granted.events]);
  }
  const next = askBlockers(withDeclaredBy(declared.state, seat), []);
  return ok(next.state, [...lead, ...next.events]);
}

/** CR 509.1c (`requireBlockOf`): the attackers `c` can block that it is required to block, when there is one. */
function specificBlockRequirement(
  state: GameState,
  c: { blocker: ObjectId; canBlock: readonly ObjectId[] },
): { mustBlockAttackers?: ObjectId[] } {
  const required = requiredAttackersOf(state, c.blocker).filter((a) => c.canBlock.includes(a));
  return required.length === 0 ? {} : { mustBlockAttackers: required };
}

function blockCandidatesWithRules(state: GameState, defender: SeatId) {
  const taxes = blockTaxes(state);
  return blockCandidates(state, defender).map((c) => ({
    ...c,
    // CR 509.1c: a creature that pays to block is not required to block.
    ...(hasRestriction(state, getObject(state, c.blocker), 'mustBlock') &&
    (!taxes.any || taxes.costOf(c.blocker).length === 0)
      ? { mustBlock: true as const }
      : {}),
    ...(!taxes.any || taxes.costOf(c.blocker).length === 0
      ? specificBlockRequirement(state, c)
      : {}),
    // CR 509.1a: a creature that can block more than one attacker says how many (absent for the usual one).
    ...(blockLimitOf(state, getObject(state, c.blocker)) > 1
      ? { maxBlocks: Math.min(blockLimitOf(state, getObject(state, c.blocker)), c.canBlock.length) }
      : {}),
  }));
}

/** The decision's list of requirements to be blocked by particular creatures, left out when there is none. */
function needsField(needs: readonly (readonly ObjectId[])[]) {
  return needs.length === 0 ? {} : { mustBeBlockedBy: needs };
}

/** The creatures among `creatures` that cannot attack (block) alone (CR 506.5), for the decision's list. */
function barredAlone(
  state: GameState,
  creatures: readonly ObjectId[],
  restriction: 'cantAttackAlone' | 'cantBlockAlone',
): ObjectId[] {
  return creatures.filter((id) => hasRestriction(state, getObject(state, id), restriction));
}

/** The declare blockers decision of `defender`: the attackers aimed at them (CR 508.5) and who can block them. */
function blockDecision(
  state: GameState,
  defender: SeatId,
  candidates: ReturnType<typeof blockCandidatesWithRules>,
): Extract<NewDecision, { kind: 'declareBlockers' }> {
  // An attacker that left the battlefield (a trigger of the declare attackers step can remove one) is no longer in combat (CR 506.4) and cannot be blocked.
  const attackers = (state.combat?.attackers ?? [])
    .filter(
      (a) =>
        state.objects[a.object]?.zone === 'battlefield' && attackerDefender(state, a) === defender,
    )
    .map((a) => ({
      attacker: a.object,
      target: a.target,
      minBlockers: minBlockersOf(state, getObject(state, a.object)),
      // CR 509.1b (D-133): "can't be blocked by more than one creature".
      ...(hasRestriction(state, getObject(state, a.object), 'cantBeBlockedByMoreThanOne') ||
      exactlyOneBlocker(state, a.object)
        ? { maxBlockers: 1 }
        : {}),
      // CR 509.1c (D-206): "must be blocked if able".
      ...(hasRestriction(state, getObject(state, a.object), 'mustBeBlocked') ||
      exactlyOneBlocker(state, a.object)
        ? { mustBeBlocked: true as const }
        : {}),
      ...(exactlyOneBlocker(state, a.object) ? { mustBeBlockedByExactlyOne: true as const } : {}),
      // CR 509.1c (Ace's Baseball Bat): "must be blocked by a Dalek if able".
      ...needsField(blockNeedsOf(state, a.object, candidates)),
      // CR 509.1c (Treeshaker Chimera): "All creatures able to block this creature do so."
      ...(hasRestriction(state, getObject(state, a.object), 'mustBeBlockedByAll')
        ? { mustBeBlockedByAll: true as const }
        : {}),
    }));
  // CR 506.5, 509.1a: "~ can't block alone", while no creature has blocked yet in this combat.
  const blockBarred =
    state.combat !== null && state.combat.blocks.length === 0
      ? barredAlone(
          state,
          candidates.map((c) => c.blocker),
          'cantBlockAlone',
        )
      : [];
  // D-149, CR 509.1d: what blocking costs, when something taxes it.
  const blockCost = blockCostFor(
    state,
    defender,
    candidates.map((c) => c.blocker),
  );
  // CR 509.1a (Berserker's Frenzy, `controlBlocks`): another player chooses the blocks of this defender's creatures, so that player is the one asked.
  const chooser = blocksChooserOf(state, defender);
  const asked =
    chooser !== undefined && state.seats[chooser]?.hasLost !== true ? chooser : defender;
  return {
    kind: 'declareBlockers',
    seat: asked,
    ...(asked === defender ? {} : { defender }),
    attackers,
    candidates,
    ...(blockersLeft(state, defender) === null
      ? {}
      : { maxBlockers: blockersLeft(state, defender) as number }),
    // CR 506.5, 509.1a: "~ can't block alone", while no creature has blocked yet in this combat.
    ...(blockBarred.length === 0 ? {} : { cantBlockAlone: blockBarred }),
    ...(blockCost === null ? {} : { blockCost }),
  };
}

/**
 * CR 510.1c, 510.1d: asks the first player with a division to make: the active player for their attackers, then each defender whose creature blocks several attackers
 * (in turn order from the active player). `decided` are the divisions the players before them made.
 */
function askDamage(
  state: GameState,
  step: DamageStep,
  choices: readonly DamageChoice[],
  decided: readonly DamageAssignment[],
): Outcome {
  const active = state.turn.activeSeat;
  const chooserOf = (c: DamageChoice) => c.chooser ?? active;
  const seats = [...new Set(choices.map(chooserOf))].sort(
    (a, b) => turnOrderRank(state, active, a) - turnOrderRank(state, active, b),
  );
  const seat = seats[0] ?? active;
  return {
    state: setPending(state, {
      kind: 'assignDamage',
      seat,
      step,
      choices: choices.filter((c) => chooserOf(c) === seat),
      ...(decided.length > 0 ? { decided } : {}),
    }),
    events: [],
  };
}

function runDamageStep(state: GameState, step: DamageStep): Outcome {
  const planned = buildDamagePlan(state, step);
  // Illusionary Mask (CR 614.1): a creature it cast face down that would assign damage is turned face up first, and the division is planned again with it face up.
  const unmasked = turnUpMasked(state, [
    ...new Set([...planned.auto, ...planned.choices].map((d) => d.source)),
  ]);
  if (unmasked.events.length === 0) {
    if (planned.choices.length > 0) return askDamage(state, step, planned.choices, []);
    return dealBatch(state, step, planned.auto, []);
  }
  const plan = buildDamagePlan(unmasked.state, step);
  if (plan.choices.length === 0)
    return dealBatch(unmasked.state, step, plan.auto, [], unmasked.events);
  const asked = askDamage(unmasked.state, step, plan.choices, []);
  return { ...asked, events: [...unmasked.events, ...asked.events] };
}

/**
 * Deals the combat damage of a step, all of it (CR 510.2), with the answers given so far to its replacement questions (CR 616.1, D-191).
 * The batch is simulated first: when an event needs one more answer, nothing has been dealt and the decision carries the plan (`resume`),
 * so the answer deals the same batch again. `lead` are the events of the answer that led here, which come first.
 */
function dealBatch(
  state: GameState,
  step: DamageStep,
  assignments: readonly DamageAssignment[],
  answers: readonly string[],
  lead: readonly GameEvent[] = [],
): Outcome {
  const dealt = dealCombatDamage(state, assignments, askingFlow(answers));
  if (dealt.kind === 'asked') {
    const { decision } = dealt;
    const resume = { step, assignments: [...assignments], answers: [...answers] };
    return {
      state: setPending(state, { ...decision, replacement: { ...decision.replacement, resume } }),
      events: [...lead],
    };
  }
  const events = [...lead, ...dealt.events];
  const granted = grantPriority(dealt.state, state.turn.activeSeat, events); // CR 510.3
  return { state: granted.state, events: [...events, ...granted.events] };
}

/**
 * The answer to a replacement question about combat damage (CR 616.1, D-191): the key is added to the answers and the batch is dealt again,
 * to the next question or to the end. The caller has checked the key against the decision.
 */
export function answerCombatReplacement(
  state: GameState,
  resume: DamageResume,
  option: string,
  chosen: GameEvent,
): Outcome {
  return dealBatch(
    { ...state, pending: null },
    resume.step,
    resume.assignments,
    [...resume.answers, option],
    [chosen],
  );
}

/**
 * The answer to the declare attackers question (CR 508.1). `seat` is the player whose creatures attack, the active player (the decision's `attackingPlayer` when another player answers it).
 *
 * "You choose which creatures attack this turn" (Master Warcraft, 2008 ruling): the player who chose the creatures (`attackingPlayer`) does not choose what they attack when one of them
 * could attack more than one thing: the active player is asked next, with exactly those creatures (`chosenBy`, `chosenAttacks`), and cannot add or take one away.
 * The cost to attack, exert and enlist are the active player's (CR 508.1g, 508.1h), and a declaration taken back goes to the player who chooses the creatures (CR 733).
 */
export function answerAttackers(
  state: GameState,
  seat: SeatId,
  attacks: readonly { attacker: ObjectId; target: AttackTarget }[],
  d: Extract<PendingDecision, { kind: 'declareAttackers' }>,
): Result {
  if (d.chosenAttacks !== undefined) {
    const group = new Set(d.chosenAttacks.map((a) => a.attacker));
    const same =
      attacks.length === group.size &&
      new Set(attacks.map((a) => a.attacker)).size === group.size &&
      attacks.every((a) => group.has(a.attacker));
    if (!same) return fail('Those creatures were chosen to attack');
  }
  const error = validateAttacks(state, seat, attacks);
  if (error) return fail(error);
  if (d.attackingPlayer !== undefined) {
    const question = attackersQuestion(state, seat);
    const choice = (attacker: ObjectId) =>
      question?.candidates.find((c) => c.attacker === attacker)?.targets ?? [];
    // CR 508.1b: what each creature attacks is the active player's to say, when there is a choice to make.
    if (question !== null && attacks.some((a) => choice(a.attacker).length > 1)) {
      const chosen = new Set(attacks.map((a) => a.attacker));
      // The creatures are chosen, so "at least one" is met (CR 508.1d) and each of them is required.
      const { mustAttackWithOne: _atLeastOne, ...narrowed } = question;
      return ok(
        setPending(
          { ...state, pending: null },
          {
            ...narrowed,
            candidates: question.candidates.filter((c) => chosen.has(c.attacker)),
            mustAttack: attacks.map((a) => a.attacker),
            chosenBy: d.seat,
            chosenAttacks: attacks.map((a) => ({ attacker: a.attacker, target: a.target })),
          },
        ),
        [],
      );
    }
  }
  return askExerts(state, seat, attacks);
}

/**
 * The declare attackers step goes on after the player who chose the attackers left the game while choosing (CR 800.4a, `controlAttacks`): the effect ended with them, and the active player
 * is asked, or priority goes to them when no creature can attack (CR 508.8).
 */
export function resumeAttackers(state: GameState): Outcome {
  return beginCombatStep(state, 'declareAttackers') ?? grantPriority(state, state.turn.activeSeat);
}

/**
 * CR 701.43d, 508.1g: "You may exert ~ as it attacks" is an optional cost to attack, chosen as the attackers are, before the cost of attacking is determined and
 * paid (CR 508.1h). Each attacker with the ability is asked in turn (a `confirmOptional` of purpose 'exert' that carries the declaration); with none left to ask
 * the declaration goes on.
 */
function askExerts(state: GameState, seat: SeatId, attacks: readonly ExertAttack[]): Result {
  const next = attacks.find((a) => a.exert === undefined && canExert(state, seat, a.attacker));
  if (next === undefined) return askEnlists(state, seat, attacks);
  const info = sourceInfo(state, next.attacker);
  return ok(
    setPending(
      { ...state, pending: null },
      {
        kind: 'confirmOptional',
        seat,
        source: next.attacker,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'exert',
        exertAttacks: attacks.map((a) => ({
          attacker: a.attacker,
          target: a.target,
          ...(a.exert === undefined ? {} : { exert: a.exert }),
        })),
      },
    ),
    [],
  );
}

/**
 * CR 702.154a, 702.154b, 508.1g: "Enlist" is an optional cost of attacking, chosen as the attackers are, after the exert questions and before the cost of attacking is determined and
 * paid. Each attacker with the keyword is asked in turn which creature to tap (a `choosePermanent` of purpose 'enlist' that carries the declaration), unless no creature can be tapped
 * for it; with none left to ask the declaration goes on.
 */
function askEnlists(state: GameState, seat: SeatId, attacks: readonly ExertAttack[]): Result {
  let answered = attacks;
  for (const a of attacks) {
    if (a.enlist !== undefined || !hasEnlist(state, a.attacker)) continue;
    const legal = enlistCandidates(state, seat, answered);
    if (legal.length === 0) {
      answered = answered.map((x) => (x.attacker === a.attacker ? { ...x, enlist: null } : x));
      continue;
    }
    return ok(
      setPending(
        { ...state, pending: null },
        {
          kind: 'choosePermanent',
          seat,
          source: a.attacker,
          purpose: 'enlist',
          min: 0,
          max: 1,
          legal,
          forCost: true,
          enlistAttacks: answered.map((x) => ({
            attacker: x.attacker,
            target: x.target,
            ...(x.exert === undefined ? {} : { exert: x.exert }),
            ...(x.enlist === undefined ? {} : { enlist: x.enlist }),
          })),
        },
      ),
      [],
    );
  }
  return finishAttackers(state, seat, answered);
}

/**
 * The answer to "which creature does this attacker enlist?" (CR 702.154a, 508.1g): the choice (none is "up to one") is kept with the declaration, then the next attacker with the
 * keyword is asked, or the declaration goes on. `cancel` takes the declaration back and asks `declareAttackers` again (CR 733).
 */
export function answerEnlist(
  state: GameState,
  seat: SeatId,
  d: Extract<PendingDecision, { kind: 'choosePermanent' }>,
  chosen: readonly ObjectId[] | 'cancel',
): Result {
  if (chosen === 'cancel') {
    const asked = declareAttackersDecision({ ...state, pending: null }, seat);
    if (asked === null) return fail('Nothing can attack');
    return ok(setPending({ ...state, pending: null }, asked), []);
  }
  const attacks = d.enlistAttacks;
  if (attacks === undefined) return fail('No attack is being declared');
  const [pick] = chosen;
  return askEnlists(
    { ...state, pending: null },
    seat,
    attacks.map((a) => (a.attacker === d.source ? { ...a, enlist: pick ?? null } : a)),
  );
}

/**
 * The answer to "exert this creature as it attacks?" (CR 701.43d, 508.1g): the answer is kept with the declaration, then the next attacker with the ability is asked,
 * or the declaration goes on. `cancel` takes the declaration back and asks `declareAttackers` again (CR 733).
 */
export function answerExert(
  state: GameState,
  seat: SeatId,
  d: Extract<PendingDecision, { kind: 'confirmOptional' }>,
  answer: boolean | 'cancel',
): Result {
  if (answer === 'cancel') {
    const asked = declareAttackersDecision({ ...state, pending: null }, seat);
    if (asked === null) return fail('Nothing can attack');
    return ok(setPending({ ...state, pending: null }, asked), []);
  }
  const attacks = d.exertAttacks;
  if (attacks === undefined) return fail('No attack is being declared');
  return askExerts(
    { ...state, pending: null },
    seat,
    attacks.map((a) => (a.attacker === d.source ? { ...a, exert: answer } : a)),
  );
}

/** The cost of attacking and the declaration, once every exert question has been answered (CR 508.1h, 508.1k). */
function finishAttackers(state: GameState, seat: SeatId, attacks: readonly ExertAttack[]): Result {
  const symbols = attackTaxSymbols(state, attacks);
  // CR 508.1h: the creatures are chosen, so the total cost is determined; it is paid before they are declared.
  const source = symbols.length === 0 ? null : firstTaxSource(state, attacks);
  if (source !== null) {
    // CR 508.1f: tapped before the cost is paid; CR 702.154a: so are the creatures chosen to enlist.
    const tapped = tapEnlisted(withAttackersTapped(state, seat, attacks), seat, attacks).state;
    return ok(
      setPending(state, {
        kind: 'payMana',
        seat,
        source,
        totalCost: symbols,
        manaSources: payableSources(tapped, seat),
        purpose: 'attackTax',
        attacks: attacks.map((a) => ({
          attacker: a.attacker,
          target: a.target,
          ...(a.exert === true ? { exert: true as const } : {}),
          ...(a.enlist == null ? {} : { enlist: a.enlist }),
        })),
      }),
      [],
    );
  }
  const declared = declareAttackers(
    { ...state, pending: null },
    seat,
    attacks,
    requiredAttackers(state, attackCandidates(state, seat)),
  );
  // CR 701.43a, 508.1g: the exerted attackers do not untap next turn, and the abilities linked to the exert ability trigger with the declaration.
  const exerted = applyExerts(declared.state, seat, attacks);
  // CR 702.154a, 508.1g: the creatures chosen to enlist are tapped, and the abilities linked to the enlist ability trigger with the declaration.
  const enlisted = applyEnlists(exerted.state, seat, attacks);
  const events = [...declared.events, ...exerted.events, ...enlisted.events];
  const granted = grantPriority(enlisted.state, seat, events); // CR 508.2
  return ok(granted.state, [...events, ...granted.events]);
}

/**
 * The answer to the payment of the cost of attacking (CR 508.1h, D-125). `cancel` takes the declaration back
 * (CR 733) and asks `declareAttackers` again. `payAuto` or `payManual` taps the attackers (CR 508.1f), pays the
 * cost with them tapped, and then declares them (CR 508.1k); a payment that does not cover the cost changes
 * nothing and the question stays.
 */
export function answerAttackPayment(
  state: GameState,
  seat: SeatId,
  attacks: readonly ExertAttack[],
  action:
    | { readonly kind: 'cancel' }
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] },
): Result {
  if (action.kind === 'cancel') {
    const asked = declareAttackersDecision({ ...state, pending: null }, seat);
    if (asked === null) return fail('Nothing can attack');
    return ok(setPending({ ...state, pending: null }, asked), []);
  }
  const symbols = attackTaxSymbols(state, attacks);
  const declared = declareAttackers(
    { ...state, pending: null },
    seat,
    attacks,
    requiredAttackers(state, attackCandidates(state, seat)),
  );
  // CR 702.154a, 508.1h: the creatures chosen to enlist are tapped before the mana is paid, so they cannot pay for it.
  const tappedForEnlist = tapEnlisted(declared.state, seat, attacks);
  let paid: { state: GameState; events: GameEvent[] };
  if (action.kind === 'payManual') {
    const r = payByTapping(tappedForEnlist.state, seat, symbols, { ability: true }, action.taps);
    if ('error' in r) return fail(r.error);
    paid = r;
  } else {
    const plan = planFor(tappedForEnlist.state, seat, symbols, { ability: true });
    if (plan === null) return fail('You cannot pay that cost');
    paid = applyPaymentPlan(tappedForEnlist.state, seat, plan, plan.lifePaid);
  }
  // The attackers tapped, the mana paid, then the attackers are declared (CR 508.1f, 508.1h, 508.1k).
  const declaration = declared.events.filter((e) => e.kind === 'attackersDeclared');
  // CR 701.43a, 508.1g: the exerted attackers (chosen before the cost was determined) do not untap next turn, and the abilities linked to exert trigger.
  const exerted = applyExerts(paid.state, seat, attacks);
  const enlisted = applyEnlists(exerted.state, seat, attacks);
  const events = [
    ...declared.events.filter((e) => e.kind !== 'attackersDeclared'),
    ...tappedForEnlist.events,
    ...paid.events,
    ...declaration,
    ...exerted.events,
    ...enlisted.events,
  ];
  const granted = grantPriority(enlisted.state, seat, events); // CR 508.2
  return ok(granted.state, [...events, ...granted.events]);
}

export function answerBlockers(
  state: GameState,
  seat: SeatId,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
): Result {
  const error = validateBlocks(state, seat, blocks);
  if (error) return fail(error);
  // CR 509.1d (D-149): the total cost to block is determined once the blockers are chosen, and paid before they are declared.
  const blockers = [...new Set(blocks.map((b) => b.blocker))];
  const symbols = blockTaxSymbols(state, blockers);
  const source = symbols.length === 0 ? null : blockTaxes(state).sourceOf(blockers);
  if (source !== null) {
    return ok(
      setPending(state, {
        kind: 'payMana',
        seat,
        source,
        totalCost: symbols,
        manaSources: payableSources(state, seat),
        purpose: 'blockTax',
        blocks: blocks.map((b) => ({ blocker: b.blocker, attacker: b.attacker })),
      }),
      [],
    );
  }
  return afterDeclaration(declareBlockers({ ...state, pending: null }, seat, blocks), seat, []);
}

/**
 * The answer to the payment of the cost of blocking (CR 509.1d, D-149). `cancel` takes the declaration back (CR 733) and asks
 * `declareBlockers` again. `payAuto` or `payManual` pays the cost and then declares the blockers; a payment that does not cover
 * the cost changes nothing and the question stays.
 */
export function answerBlockPayment(
  state: GameState,
  seat: SeatId,
  blocks: readonly { blocker: ObjectId; attacker: ObjectId }[],
  action:
    | { readonly kind: 'cancel' }
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] },
): Result {
  const cleared: GameState = { ...state, pending: null };
  if (action.kind === 'cancel') {
    const asked = beginCombatStep(cleared, 'declareBlockers');
    return asked === null ? fail('Nothing can block') : ok(asked.state, asked.events);
  }
  const symbols = blockTaxSymbols(state, [...new Set(blocks.map((b) => b.blocker))]);
  let paid: { state: GameState; events: GameEvent[] };
  if (action.kind === 'payManual') {
    const r = payByTapping(cleared, seat, symbols, { ability: true }, action.taps);
    if ('error' in r) return fail(r.error);
    paid = r;
  } else {
    const plan = planFor(cleared, seat, symbols, { ability: true });
    if (plan === null) return fail('You cannot pay that cost');
    paid = applyPaymentPlan(cleared, seat, plan, plan.lifePaid);
  }
  return afterDeclaration(declareBlockers(paid.state, seat, blocks), seat, paid.events);
}

export function answerDamage(
  state: GameState,
  step: DamageStep,
  assignments: readonly DamageAssignment[],
  asked: Extract<PendingDecision, { kind: 'assignDamage' }>,
): Result {
  const plan = buildDamagePlan(state, step);
  const decided = asked.decided ?? [];
  const done = new Set([...decided.map((a) => a.source), ...asked.choices.map((c) => c.source)]);
  const error = validateAssignments(asked.choices, assignments);
  if (error) return fail(error);
  const answered = [...decided, ...assignments];
  // Others still to choose (a defender whose creature blocks several attackers, CR 510.1d): they are asked next.
  const waiting = plan.choices.filter((c) => !done.has(c.source));
  if (waiting.length > 0) {
    const next = askDamage({ ...state, pending: null }, step, waiting, answered);
    return ok(next.state, next.events);
  }
  const dealt = dealBatch({ ...state, pending: null }, step, [...plan.auto, ...answered], []);
  return ok(dealt.state, dealt.events);
}

/** A default legal division for the AI and UI: lethal to each blocker in order, the rest onward. */
export function defaultDivision(choices: readonly DamageChoice[]): DamageAssignment[] {
  const out: DamageAssignment[] = [];
  for (const c of choices) {
    let left = c.power;
    for (const [i, b] of c.blockers.entries()) {
      const isLast = i === c.blockers.length - 1;
      // Without a trample target the last blocker takes whatever remains.
      const give = isLast && c.tramplesOver === null ? left : Math.min(left, b.lethal);
      if (give > 0)
        out.push({ source: c.source, to: { kind: 'object', id: b.object }, amount: give });
      left -= give;
    }
    if (left > 0 && c.tramplesOver) {
      out.push({ source: c.source, to: c.tramplesOver, amount: left });
    }
  }
  return out;
}
