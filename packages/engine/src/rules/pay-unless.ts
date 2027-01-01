/**
 * "Counter it unless its controller pays [cost]" (CR 702.21a Ward, CR 701.6 Counter): the part of a
 * resolving ability that lets a player pay to keep a spell or ability on the stack. The same flow runs
 * "[do something] unless [that player] pays [cost]" (CR 118.12a, D-111, `unlessPays`): the question goes
 * to the player the effect names, and when they do not pay (or cannot) the effect happens instead of the
 * counter (purpose 'unlessPays', no `subject`).
 *
 * The flow, one `counterUnlessPays` instruction per spell or ability named:
 * 1. stage 'ask': if the controller of the spell or ability (the payer, CR 702.21a "that player")
 *    cannot pay the whole cost, it is countered at once (CR 118.3: a cost that cannot be paid is not
 *    paid) and nobody is asked, so `getLegalActions` never offers what the engine would refuse.
 *    Otherwise the payer is asked a `confirmOptional` with the cost. The purpose of both questions is
 *    the instruction's: 'ward' for the triggering spell or ability of Ward, 'counterUnlessPays' for
 *    "Counter target spell unless its controller pays {3}".
 * 2. decline: it is countered (the same `countered` event and move as the `counter` effect).
 * 3. accept: the life is paid now (CR 119.4); a discard cost (Ward—Discard a card, D-095) is paid next:
 *    with exactly as many cards in hand as asked they all go, with more the instruction goes to stage
 *    'discard' and the payer gets a `chooseCards` decision (no `cancel`: they accepted); if the cost
 *    has a sacrifice (Ward—Sacrifice a legendary artifact or legendary creature, CR 701.21a) the payer sacrifices permanents they control that match: with exactly as many as asked they all go,
 *    with more the instruction goes to stage 'sacrifice' and the payer gets a `choosePermanent` decision (no `cancel`); cards their opponents own in exile (Ulamog's Nullifier, CR 608.2d)
 *    go the same way, at stage 'putExile' with a `chooseCards` decision; if the cost
 *    has mana the instruction goes to stage 'pay' and the payer gets a `payMana` decision (the same
 *    purpose) for the mana, the same decision and the same payment code as a spell's cost, with the
 *    sources they may tap now (CR 605.3a). `cancel` there means "do not pay": it is countered.
 * 4. paid: the instruction ends and the spell or ability stays on the stack.
 *
 * Mana cannot be paid mid-resolution by the casting transaction (it needs `GameState.casting`), so
 * this module asks for it itself. Mana in the payer's pool counts; mana restricted to spells does
 * not (CR 106.6: the payment is not for a spell).
 */

import type { Cost, ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { linkedExileToGraveyard, opponentExileCandidates } from './activation-exile';
import { manaSymbolsOf } from './alt-costs';
import { blightCandidates } from './blight-candidates';
import { blightChosenEvent, putBlightCounters } from './blight-effect';
import { controllerOf } from './control';
import { discardCandidates, discardCostDecision, discardObjects } from './discard-cost';
import { loseEnergy } from './energy';
import { lifeOf } from './enters';
import { applyPaymentPlan, payableSources, planFor } from './mana-engine';
import { unmaskBeforeTap } from './masked';
import { type ManualTap, payByTapping } from './pay-manual';
import { lifeLossIsLocked } from './player-lock';
import { sacrificeCandidates, sacrificePermanent } from './sacrifice';
import { recordObjectsTogether } from './simultaneous';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';
import {
  manaAfterWaterbend,
  tappedFor,
  waterbendCandidates,
  waterbendCap,
  waterbendSets,
} from './waterbend-cost';

/**
 * "Counter it unless its controller pays" (`counterUnlessPays`) and "[do something] unless [that player]
 * pays" (`unlessPays`, CR 118.12a, D-111): the same question and payment, a different thing when the
 * payer does not pay: the spell or ability is countered, or the effect happens.
 */
export type UnlessInstruction = Extract<Instruction, { kind: 'counterUnlessPays' | 'unlessPays' }>;

/** The question's purpose: the instruction's own for a counter, 'unlessPays' for the general form. */
function purposeOf(
  head: UnlessInstruction,
): 'ward' | 'counterUnlessPays' | 'unlessPays' | 'mayPay' {
  if (head.kind === 'counterUnlessPays') return head.purpose;
  return head.ifPaid === true ? 'mayPay' : 'unlessPays';
}

/** The `upkeep` of the decisions of an Echo or Cumulative upkeep payment (D-127); nothing for any other. */
function upkeepField(head: UnlessInstruction): { readonly upkeep?: 'echo' | 'cumulativeUpkeep' } {
  return head.kind === 'unlessPays' && head.upkeep !== undefined ? { upkeep: head.upkeep } : {};
}

/**
 * What runs once the payment is made: nothing for "unless" (the payer kept what they wanted), the effect
 * for "you may pay [cost]. If you do, [effect]" (`mayPay`, CR 702.101a, D-120), ahead of the rest of the queue.
 */
function paid(head: UnlessInstruction, rest: readonly Instruction[]): readonly Instruction[] {
  if (head.kind !== 'unlessPays' || (head.ifPaid !== true && head.repeat !== true)) return rest;
  return [
    ...(head.whenPaid ?? [
      {
        kind: 'effect' as const,
        effect: head.effect,
        ...(head.as === undefined ? {} : { as: head.as }),
      },
    ]),
    ...rest,
  ];
}

/** What happens when the payer does not pay (declines, cannot, or backs out of the payment). */
function notPaid(state: GameState, head: UnlessInstruction, by: SeatId): StepOutcome {
  if (head.kind === 'counterUnlessPays') {
    return counterOutcome(state, head.object, by, head.exileInstead === true);
  }
  // "You may pay [cost]. If you do, [effect]": not paying (or not being able to) does nothing (D-120).
  if (head.ifPaid === true) {
    return head.otherwise === undefined ? done(state) : done(state, [], head.otherwise);
  }
  // CR 118.12a (Indulgent Tormentor): "unless [a player] sacrifices a creature or pays 3 life": the player may pay either, so a player who did not pay the first is asked about the next
  // (a cost they cannot pay is skipped, CR 118.3), and the effect happens only when they pay none.
  const [alternative, ...others] = head.orCosts ?? [];
  if (alternative !== undefined) {
    const { orCosts: _asked, ...single } = head;
    void _asked;
    return done(
      state,
      [],
      [
        {
          ...single,
          cost: alternative,
          stage: 'ask',
          ...(others.length === 0 ? {} : { orCosts: others }),
        },
      ],
    );
  }
  // CR 118.12a: "[A player] may [pay]. If [that player] doesn't, [do something]": the effect is the
  // controller's, and "you may" asks the controller now (after the payer decided).
  return done(state, [], [effectOf(head)]);
}

function effectOf(head: Extract<UnlessInstruction, { kind: 'unlessPays' }>): Instruction {
  return head.optional
    ? { kind: 'mayEffect', effect: head.effect, answer: null }
    : { kind: 'effect', effect: head.effect, ...(head.as === undefined ? {} : { as: head.as }) };
}

/**
 * The cards of exile the cost puts into their owners' graveyards ("you may put two cards your opponents own from exile into their owners' graveyards", Ulamog's Nullifier, CR 608.2d,
 * 108.3): the cards the payer may choose and how many, or null when the cost has none. One such cost at most (`supported.ts`).
 */
function opponentExileOf(
  state: GameState,
  payer: SeatId,
  source: ObjectId,
  cost: readonly Cost[],
): { readonly legal: readonly ObjectId[]; readonly count: number } | null {
  const c = cost.find((x) => x.kind === 'putOpponentExileInGraveyard');
  if (c?.kind !== 'putOpponentExileInGraveyard') return null;
  return {
    legal: opponentExileCandidates(state, payer, source, c.filter),
    count: c.count ?? 1,
  };
}

/**
 * The cards of the payer's hand the cost may discard (CR 701.9, 118.3): the whole hand, or the cards its `filter` matches ("unless you discard a land card", Fallow Wurm). Only one
 * filter is read: the first `discard` cost that has one.
 */
function discardPool(
  state: GameState,
  payer: SeatId,
  cost: readonly Cost[],
  source: ObjectId | null,
): ObjectId[] {
  const hand = getSeat(state, payer).hand;
  const spec = cost.find((c) => c.kind === 'discard' && c.filter !== undefined);
  const anchor = source ?? hand[0];
  if (spec === undefined || spec.kind !== 'discard' || anchor === undefined) return [...hand];
  return discardCandidates(state, payer, anchor, spec);
}

/** Whether the cost discards at random (CR 701.9b): the seeded generator picks the cards. */
function discardsAtRandom(cost: readonly Cost[]): boolean {
  return cost.some((c) => c.kind === 'discard' && c.random === true);
}

/** The number of cards the cost discards (CR 701.9): the sum of its `discard` costs. */
export function discardOf(cost: readonly Cost[]): number {
  return cost.reduce((n, c) => n + (c.kind === 'discard' ? c.count : 0), 0);
}

/** The -1/-1 counters the cost puts on a creature of the payer (Ward—Blight 2, CR 701.68a): the sum of its `blight` costs. */
export function blightOf(cost: readonly Cost[]): number {
  return cost.reduce((n, c) => n + (c.kind === 'blight' ? c.count : 0), 0);
}

/** The permanents the cost sacrifices (Ward—Sacrifice a creature, CR 701.21a): the filter and how many, or null when it sacrifices none. Only a filter is run (`validateCard`, `supported.ts`). */
export function sacrificeOf(
  cost: readonly Cost[],
): { readonly filter: ObjectFilter; readonly count: number } | null {
  for (const c of cost) {
    if (c.kind === 'sacrifice' && !('kind' in c.what)) {
      return { filter: c.what, count: c.count ?? 1 };
    }
  }
  return null;
}

/** The permanent a `{ kind: 'target' }` sacrifice cost names (Enchanter's Bane): the cost sacrifices that one permanent and nothing else. */
/** The permanent the ability belongs to, sacrificed as a cost (Canoptek Wraith, "you may pay {3} and sacrifice it"): the cost sacrifices that one permanent and nothing else. */
function sacrificesThis(cost: readonly Cost[]): boolean {
  return cost.some((c) => c.kind === 'sacrifice' && 'kind' in c.what && c.what.kind === 'this');
}

function sacrificesTarget(cost: readonly Cost[]): boolean {
  return cost.some((c) => c.kind === 'sacrifice' && 'kind' in c.what && c.what.kind === 'target');
}

/**
 * The permanents the payer may sacrifice for the cost (CR 701.21a): those a filter matches among the permanents they control, or, for "unless that player sacrifices it", the one
 * permanent a target named, when the payer controls it and it can be sacrificed.
 */
function unlessSacrificeChoices(
  state: GameState,
  payer: SeatId,
  source: ObjectId | null,
  cost: readonly Cost[],
  only: ObjectId | undefined,
): { readonly legal: ObjectId[]; readonly count: number } | null {
  if (sacrificesTarget(cost)) {
    const obj = only === undefined ? undefined : state.objects[only];
    const legal =
      only !== undefined &&
      obj?.zone === 'battlefield' &&
      controllerOf(state, obj) === payer &&
      sacrificeCandidates(state, payer, source, {}).includes(only)
        ? [only]
        : [];
    return { legal, count: 1 };
  }
  // CR 701.21a (Canoptek Wraith): the permanent itself, when the payer still controls it and it can be sacrificed.
  if (sacrificesThis(cost)) {
    const obj = source === null ? undefined : state.objects[source];
    const legal =
      source !== null &&
      obj?.zone === 'battlefield' &&
      controllerOf(state, obj) === payer &&
      sacrificeCandidates(state, payer, source, {}).includes(source)
        ? [source]
        : [];
    return { legal, count: 1 };
  }
  const sacrifice = sacrificeOf(cost);
  if (sacrifice === null) return null;
  return {
    legal: sacrificeCandidates(state, payer, source, sacrifice.filter),
    count: sacrifice.count,
  };
}

/** The energy counters the cost removes (CR 107.14, D-209): the sum of its `energy` costs. */
export function energyOf(cost: readonly Cost[]): number {
  return cost.reduce((n, c) => n + (c.kind === 'energy' ? c.count : 0), 0);
}

/**
 * Whether `payer` can pay the whole cost now: the life (CR 119.4 lets a player pay all of theirs),
 * the cards to discard (CR 118.3: they need that many in hand), and the mana, planned from the pool
 * and their untapped sources after the life is paid. Only `mana`, `payLife` and `discard` costs
 * exist here (`validateCard`); any other kind cannot be paid.
 */
export function canPayUnless(
  state: GameState,
  payer: SeatId,
  cost: readonly Cost[],
  source: ObjectId | null = null,
  only?: ObjectId,
): boolean {
  if (
    cost.some(
      (c) =>
        c.kind !== 'mana' &&
        c.kind !== 'payLife' &&
        c.kind !== 'discard' &&
        c.kind !== 'energy' &&
        c.kind !== 'blight' &&
        c.kind !== 'sacrifice' &&
        c.kind !== 'waterbend' &&
        c.kind !== 'putOpponentExileInGraveyard',
    )
  ) {
    return false;
  }
  // CR 608.2d, 118.3 (Ulamog's Nullifier): the payer needs that many face-up cards their opponents own in exile.
  if (cost.some((c) => c.kind === 'putOpponentExileInGraveyard')) {
    const exiled = source === null ? null : opponentExileOf(state, payer, source, cost);
    if (exiled === null || exiled.legal.length < exiled.count) return false;
  }
  // CR 701.68b: a player with no creature that can take the counters can't choose to blight, so can't pay (CR 118.3).
  if (blightOf(cost) > 0 && blightCandidates(state, payer).length === 0) return false;
  // CR 701.21a, 118.3: the payer sacrifices permanents they control, so they need that many that match (and that can be sacrificed).
  const sacrifice = unlessSacrificeChoices(state, payer, source, cost, only);
  if (sacrifice !== null && sacrifice.legal.length < sacrifice.count) return false;
  const life = lifeOf(cost);
  const seat = getSeat(state, payer);
  if (life > 0 && (seat.life < life || lifeLossIsLocked(state, payer))) return false;
  // CR 107.14, 118.3 (D-209): {E} is paid by removing an energy counter, so the payer needs that many.
  if ((seat.energy ?? 0) < energyOf(cost)) return false;
  if (discardPool(state, payer, cost, source).length < discardOf(cost)) return false;
  const symbols = unlessMana(cost);
  if (symbols.length === 0) return true;
  const afterLife = life > 0 ? loseLifeBy(state, payer, life) : state;
  // CR 701.67a: artifacts and creatures may be tapped for the generic mana of a waterbend cost.
  if (waterbendOf(cost) > 0) return waterbendChoices(afterLife, payer, cost).length > 0;
  return planFor(afterLife, payer, symbols, { ability: true }) !== null;
}

/** The generic mana of the waterbend costs (Ward—Waterbend {4}, CR 701.67a). */
function waterbendOf(cost: readonly Cost[]): number {
  return cost.reduce((n, c) => n + (c.kind === 'waterbend' ? c.amount : 0), 0);
}

/** All the mana of the cost, a waterbend cost counted as its generic mana. */
function unlessMana(cost: readonly Cost[]): string[] {
  const waterbend = waterbendOf(cost);
  return [...manaSymbolsOf(cost), ...(waterbend > 0 ? [String(waterbend)] : [])];
}

/** The sets of permanents the payer may tap for the waterbend cost that leave mana they can pay (CR 701.67a, 701.67b). */
function waterbendChoices(state: GameState, payer: SeatId, cost: readonly Cost[]): ObjectId[][] {
  const mana = unlessMana(cost);
  return waterbendSets(
    state,
    payer,
    waterbendCap(waterbendOf(cost), mana),
    mana,
    (after, left) => left.length === 0 || planFor(after, payer, left, { ability: true }) !== null,
  );
}

/** The mana still to pay for the cost, the state with the permanents chosen for waterbend tapped, and the events of those taps. */
function unlessPayment(state: GameState, head: UnlessInstruction, payer: SeatId) {
  const taps = head.waterbent ?? [];
  const events: GameEvent[] = [];
  // CR 614.1: a chosen creature that Illusionary Mask cast face down is turned face up instead of tapping masked.
  const unmasked = unmaskBeforeTap(state, taps, events);
  events.push(...taps.map((object): GameEvent => ({ kind: 'tapped', object, by: payer })));
  return {
    tapped: tappedFor(unmasked, taps),
    symbols: manaAfterWaterbend(unlessMana(head.cost), taps.length),
    events,
  };
}

/** CR 701.6: the spell or ability is countered: the event, then it leaves the stack. */
export function counterOutcome(
  state: GameState,
  object: ObjectId,
  by: SeatId,
  exileInstead = false,
): StepOutcome {
  return done(
    state,
    [{ kind: 'countered', object, by }],
    [
      {
        kind: 'move',
        object,
        // CR 701.6a, 614.1a: "exile it instead of putting it into its owner's graveyard".
        to: exileInstead ? 'exile' : 'graveyard',
        position: 'top',
        tapped: false,
        commanderChoice: null,
      },
    ],
  );
}

/** Runs the instruction: counters at once, asks the question, or asks for the mana. */
export function runCounterUnlessPays(
  state: GameState,
  res: ResolutionContext,
  instruction: UnlessInstruction,
): StepOutcome {
  let payer: SeatId;
  if (instruction.kind === 'counterUnlessPays') {
    const target = state.objects[instruction.object];
    // CR 608.2b: gone already (countered in response, say): nothing to counter, nothing to pay.
    if (target?.zone !== 'stack') return done(state);
    payer = controllerOf(state, target);
  } else {
    payer = instruction.seat;
  }
  // CR 800.4f: a cost that a player who has left the game would pay, or choose whether to pay, is not paid, at any stage of the payment; nobody is asked.
  if (getSeat(state, payer).hasLost) return notPaid(state, instruction, res.controller);
  if (instruction.stage === 'ask') {
    // CR 118.3: a cost that cannot be paid is not paid, so nobody is asked.
    if (
      !canPayUnless(
        state,
        payer,
        instruction.cost,
        res.source,
        instruction.kind === 'unlessPays' ? instruction.sacrificeOnly : undefined,
      )
    ) {
      return notPaid(state, instruction, res.controller);
    }
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat: payer,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost: instruction.cost,
        purpose: purposeOf(instruction),
        ...(instruction.kind === 'counterUnlessPays' ? { subject: instruction.object } : {}),
        ...(instruction.kind === 'unlessPays' && instruction.subject !== undefined
          ? { subject: instruction.subject }
          : {}),
        ...upkeepField(instruction),
      },
    };
  }
  if (instruction.stage === 'blight') {
    // CR 701.68a: the creature of the payer that gets the -1/-1 counters; they accepted, so no `cancel`.
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: payer,
        source: res.object,
        purpose: 'blight',
        min: 1,
        max: 1,
        legal: blightCandidates(state, payer),
      },
    };
  }
  if (instruction.stage === 'sacrifice') {
    // CR 701.21a: the permanents of the payer that are sacrificed; they accepted, so no `cancel`.
    const cost = unlessSacrificeChoices(
      state,
      payer,
      res.source,
      instruction.cost,
      instruction.kind === 'unlessPays' ? instruction.sacrificeOnly : undefined,
    );
    const legal = cost === null ? [] : cost.legal;
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: payer,
        source: res.object,
        purpose: 'sacrifice',
        min: cost?.count ?? 0,
        max: cost?.count ?? 0,
        legal,
      },
    };
  }
  if (instruction.stage === 'putExile') {
    // CR 608.2d, 108.3 (Ulamog's Nullifier): the cards of exile their opponents own that go to their owners' graveyards; they accepted, so no `cancel`.
    const exiled = opponentExileOf(state, payer, res.source, instruction.cost);
    const count = exiled?.count ?? 0;
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: payer,
        source: res.object,
        purpose: 'exile',
        zone: 'exile',
        legal: exiled?.legal ?? [],
        min: count,
        max: count,
        reveal: true,
        prompt:
          count === 1
            ? 'Put a card an opponent owns from exile into its owner’s graveyard.'
            : `Put ${count} cards your opponents own from exile into their owners’ graveyards.`,
      },
    };
  }
  if (instruction.stage === 'waterbend') {
    // CR 701.67a: the artifacts and creatures tapped for the generic mana; none pays all in mana.
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: payer,
        source: res.object,
        purpose: 'waterbendCost',
        min: 0,
        max: waterbendCap(waterbendOf(instruction.cost), unlessMana(instruction.cost)),
        legal: waterbendCandidates(state, payer),
        choices: waterbendChoices(state, payer, instruction.cost),
      },
    };
  }
  if (instruction.stage === 'discard') {
    // The cards to discard, chosen by the payer from their hand; they accepted, so no `cancel`.
    return {
      state,
      events: [],
      front: [],
      needs: discardCostDecision(
        payer,
        res.object,
        discardPool(state, payer, instruction.cost, res.source),
        discardOf(instruction.cost),
        false,
      ),
    };
  }
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'payMana',
      seat: payer,
      source: res.object,
      totalCost: unlessPayment(state, instruction, payer).symbols,
      manaSources: payableSources(unlessPayment(state, instruction, payer).tapped, payer),
      purpose: purposeOf(instruction),
      ...(instruction.kind === 'counterUnlessPays' ? { subject: instruction.object } : {}),
      ...upkeepField(instruction),
    },
  };
}

/** What an answer changes: the state, the events, and the queue the resolution continues with. */
export interface UnlessAnswer {
  readonly state: GameState;
  readonly events: GameEvent[];
  readonly queue: readonly Instruction[];
  /** The permanents the payment sacrificed, which the effect after the payment reads as `sacrificed` (CR 701.21a, 603.12; Three Dog, Galaxy News DJ). */
  readonly sacrificed?: readonly ObjectId[];
}

/**
 * The payer declined, or backed out of the payment with `cancel`: it is countered. `declined` is
 * true when they answered the question (`optionalAnswered` is emitted), false for a `cancel`.
 */
export function declineUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  declined: boolean,
): UnlessAnswer {
  const out = notPaid(state, head, res.controller);
  const events: GameEvent[] = declined
    ? [{ kind: 'optionalAnswered', seat: payer, source: res.object, accepted: false }]
    : [];
  return {
    state,
    events: [...events, ...out.events],
    queue: [...out.front, ...res.queue.slice(1)],
  };
}

/**
 * The payer accepted: the life is paid now, then the cards (all of the hand when it holds exactly
 * that many, otherwise the question comes next), then the mana if the cost has any.
 */
export function acceptUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
): UnlessAnswer {
  const events: GameEvent[] = [
    { kind: 'optionalAnswered', seat: payer, source: res.object, accepted: true },
  ];
  let next = state;
  const life = lifeOf(head.cost);
  if (life > 0) {
    const before = getSeat(next, payer).life;
    next = loseLifeBy(next, payer, life);
    events.push({ kind: 'lifeChanged', seat: payer, from: before, to: before - life });
  }
  // CR 107.14 (D-209): the energy is paid now, as the life is.
  const energy = energyOf(head.cost);
  if (energy > 0) {
    const paid = loseEnergy(next, payer, energy);
    next = paid.state;
    events.push(...paid.events);
  }
  const rest = res.queue.slice(1);
  let sacrificed: readonly ObjectId[] = [];
  // CR 701.68a (Ward—Blight 2): with several creatures that can take the counters the payer chooses one (stage 'blight'); with one the engine chooses it.
  const blight = blightOf(head.cost);
  if (blight > 0) {
    const legal = blightCandidates(next, payer);
    if (legal.length > 1)
      return { state: next, events, queue: [{ ...head, stage: 'blight' }, ...rest] };
    const [only] = legal;
    if (only !== undefined) {
      const put = putBlightCounters(next, only, blight, payer);
      next = put.state;
      events.push(blightChosenEvent(payer, res.object, [only], true), ...put.events);
    }
  }
  // CR 701.21a (Ward—Sacrifice a legendary creature): with exactly as many permanents that match as are asked for the engine chooses them, with more the payer chooses (stage 'sacrifice').
  const sacrifice = unlessSacrificeChoices(
    next,
    payer,
    res.source,
    head.cost,
    head.kind === 'unlessPays' ? head.sacrificeOnly : undefined,
  );
  if (sacrifice !== null) {
    const legal = sacrifice.legal;
    if (legal.length > sacrifice.count) {
      return { state: next, events, queue: [{ ...head, stage: 'sacrifice' }, ...rest] };
    }
    const gone = sacrificeAll(next, payer, res, legal, true);
    if (gone === null) {
      // The permanent was gone between the question and the payment: nothing was paid.
      const out = notPaid(next, head, res.controller);
      return {
        state: out.state,
        events: [...events, ...out.events],
        queue: [...out.front, ...rest],
      };
    }
    next = gone.state;
    events.push(...gone.events);
    sacrificed = legal;
  }
  // CR 608.2d (Ulamog's Nullifier): with exactly as many cards of exile as are asked for they all go to their owners' graveyards, with more the payer chooses (stage 'putExile').
  const exiled = opponentExileOf(next, payer, res.source, head.cost);
  if (exiled !== null) {
    if (exiled.legal.length > exiled.count) {
      return {
        state: next,
        events,
        queue: [{ ...head, stage: 'putExile' }, ...rest],
        ...(sacrificed.length === 0 ? {} : { sacrificed }),
      };
    }
    const moved = linkedExileToGraveyard(next, exiled.legal);
    if (moved !== null) {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  const discard = discardOf(head.cost);
  const hand = discardPool(next, payer, head.cost, res.source);
  if (discard > 0 && discardsAtRandom(head.cost)) {
    // CR 701.9b (Balduvian Horde): "discard a card at random": the game's seeded generator picks the cards, so nobody is asked.
    const [picked, rng] = shuffle(hand, next.rng);
    const moved = discardObjects({ ...next, rng }, payer, picked.slice(0, discard));
    if (moved !== null) {
      next = moved.state;
      events.push(...moved.events);
    }
    return {
      state: next,
      events,
      queue: afterDiscard(head, rest),
      ...(sacrificed.length === 0 ? {} : { sacrificed }),
    };
  }
  if (discard > 0 && hand.length > discard) {
    return {
      state: next,
      events,
      queue: [{ ...head, stage: 'discard' }, ...rest],
      ...(sacrificed.length === 0 ? {} : { sacrificed }),
    };
  }
  if (discard > 0) {
    const moved = discardObjects(next, payer, hand);
    if (moved !== null) {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  return {
    state: next,
    events,
    queue: afterDiscard(head, rest),
    ...(sacrificed.length === 0 ? {} : { sacrificed }),
  };
}

/**
 * Sacrifices `ids`, permanents of `payer`, together as the payment of a cost (CR 701.21a, 603.10a): the `permanentsChosen` event, then each `sacrificed`. Null when one can't be sacrificed
 * now (it is gone or can't be sacrificed): the caller checked the answer against the decision, so this is the rare change of state between the question and the answer.
 */
function sacrificeAll(
  state: GameState,
  payer: SeatId,
  res: ResolutionContext,
  ids: readonly ObjectId[],
  automatic: boolean,
): { readonly state: GameState; readonly events: GameEvent[] } | null {
  const events: GameEvent[] = [
    {
      kind: 'permanentsChosen',
      seat: payer,
      source: res.object,
      objects: ids,
      purpose: 'sacrifice',
      automatic,
    },
  ];
  let next = recordObjectsTogether(state, ids);
  for (const id of ids) {
    const done = sacrificePermanent(next, id, payer, ids.length > 1);
    if (done === null) return null;
    next = done.state;
    events.push(...done.events);
  }
  return { state: next, events };
}

/** What is left of the cost once the life and the cards are paid: the mana, or nothing. */
function afterDiscard(
  head: UnlessInstruction,
  rest: readonly Instruction[],
): readonly Instruction[] {
  if (waterbendOf(head.cost) > 0) return [{ ...head, stage: 'waterbend' }, ...rest];
  const needsMana = manaSymbolsOf(head.cost).length > 0;
  return needsMana ? [{ ...head, stage: 'pay' }, ...rest] : paid(head, rest);
}

/**
 * The payer chose the cards to discard (stage 'discard'): they go to the graveyard, then the mana.
 * Null when a card is not in their hand (the caller checked the answer against the decision).
 */
export function discardUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  chosen: readonly ObjectId[],
): UnlessAnswer | null {
  const moved = discardObjects(state, payer, chosen);
  if (moved === null) return null;
  return {
    state: moved.state,
    events: moved.events,
    queue: afterDiscard(head, res.queue.slice(1)),
  };
}

/**
 * The payer chose the cards of exile that go to their owners' graveyards (stage 'putExile', CR 608.2d, Ulamog's Nullifier): they go, then the mana. Null when the answer is not as
 * many of the cards that may be chosen as the cost asks (the caller checked the answer against the decision).
 */
export function putExileUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  chosen: readonly ObjectId[],
): UnlessAnswer | null {
  const exiled = opponentExileOf(state, payer, res.source, head.cost);
  if (exiled === null || chosen.length !== exiled.count) return null;
  if (!chosen.every((id) => exiled.legal.includes(id))) return null;
  const moved = linkedExileToGraveyard(state, chosen);
  if (moved === null) return null;
  return {
    state: moved.state,
    events: moved.events,
    queue: afterDiscard(head, res.queue.slice(1)),
  };
}

/**
 * The payer chose the creature that gets the -1/-1 counters of a blight cost (stage 'blight', CR 701.68a): the counters go on, then what is left of the cost. Null when the
 * creature is not one of the candidates (the caller checked the answer against the decision).
 */
export function blightUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  chosen: readonly ObjectId[],
): UnlessAnswer | null {
  const [id] = chosen;
  if (id === undefined || !blightCandidates(state, payer).includes(id)) return null;
  const put = putBlightCounters(state, id, blightOf(head.cost), payer);
  return {
    state: put.state,
    events: [blightChosenEvent(payer, res.object, [id], false), ...put.events],
    queue: afterDiscard(head, res.queue.slice(1)),
  };
}

/**
 * The payer chose the permanents to sacrifice (stage 'sacrifice', CR 701.21a): they are sacrificed together, then what is left of the cost. Null when the answer is not
 * as many of the permanents that can be sacrificed as the cost asks (the caller checked the answer against the decision).
 */
export function sacrificeUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  chosen: readonly ObjectId[],
): UnlessAnswer | null {
  const cost = unlessSacrificeChoices(
    state,
    payer,
    res.source,
    head.cost,
    head.kind === 'unlessPays' ? head.sacrificeOnly : undefined,
  );
  if (cost === null || chosen.length !== cost.count) return null;
  const legal = cost.legal;
  if (!chosen.every((id) => legal.includes(id))) return null;
  const gone = sacrificeAll(state, payer, res, chosen, false);
  if (gone === null) return null;
  return {
    state: gone.state,
    events: gone.events,
    queue: afterDiscard(head, res.queue.slice(1)),
    sacrificed: chosen,
  };
}

/**
 * The payer's answer to the mana payment: `payAuto` (the planner chooses the sources) or
 * `payManual` (the sources they tapped). An error leaves everything as it was.
 */
export function payUnlessMana(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  action:
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] },
): UnlessAnswer | { readonly error: string } {
  const { tapped, symbols, events } = unlessPayment(state, head, payer);
  const rest = res.queue.slice(1);
  if (action.kind === 'payManual') {
    const payment = payByTapping(tapped, payer, symbols, { ability: true }, action.taps);
    if ('error' in payment) return { error: payment.error };
    return {
      state: payment.state,
      events: [...events, ...payment.events],
      queue: paid(head, rest),
    };
  }
  const plan = planFor(tapped, payer, symbols, { ability: true });
  if (plan === null) return { error: 'You cannot pay that cost' };
  const applied = applyPaymentPlan(tapped, payer, plan, plan.lifePaid);
  return { state: applied.state, events: [...events, ...applied.events], queue: paid(head, rest) };
}

/** The payer chose what to tap for a waterbend cost: the rest is paid in mana, or the cost is paid. Null when the choice leaves mana they can't pay. */
export function waterbendUnless(
  state: GameState,
  res: ResolutionContext,
  head: UnlessInstruction,
  payer: SeatId,
  chosen: readonly ObjectId[],
): UnlessAnswer | null {
  const next: UnlessInstruction = { ...head, stage: 'pay', waterbent: chosen };
  const { tapped, symbols, events } = unlessPayment(state, next, payer);
  const rest = res.queue.slice(1);
  const chose: GameEvent[] =
    chosen.length === 0
      ? []
      : [
          {
            kind: 'permanentsChosen',
            seat: payer,
            source: res.object,
            objects: chosen,
            purpose: 'waterbendCost',
            automatic: false,
          },
        ];
  if (symbols.length === 0) {
    return { state: tapped, events: [...chose, ...events], queue: paid(head, rest) };
  }
  if (planFor(tapped, payer, symbols, { ability: true }) === null) return null;
  return { state, events: chose, queue: [next, ...rest] };
}
