/**
 * CasualAgent (SPEC 9): a beginner opponent. It plays a land, casts its most expensive castable
 * spell, attacks when that looks safe, blocks when that looks good, and never taps mana by hand
 * (the casting flow pays with `payAuto`) or concedes. The heuristics are deliberately weak but
 * sensible; the stronger HeuristicAgent comes later. It has its own seeded PRNG for tie-breaks and
 * never throws: a failing handler falls back to the first safe legal action and the fallback is
 * recorded, exactly like RandomLegalAgent.
 */

import {
  type Action,
  createRng,
  type DecisionHandlers,
  type GameView,
  handleDecision,
  nextInt,
  type PendingDecision,
  type RngState,
  type TargetsDecision,
} from '@commander-arena/engine';
import { affordableAnswer } from './affordable-targets';
import type { Agent, DecideContext, FallbackRecord } from './agent';
import { chooseAmassArmy } from './casual-amass';
import { chooseAttachments } from './casual-attach-choice';
import { chooseBolsterCreature } from './casual-bolster';
import { chooseChampion } from './casual-champion';
import { chooseCardsToLose, chooseMulligan, chooseTargets } from './casual-choices';
import { chooseForController } from './casual-chooser';
import { chooseAttackers, chooseBlockers } from './casual-combat';
import { conspireAnswer } from './casual-conspire';
import { upkeepAnswer, wardDiscardAnswer } from './casual-costs';
import { chooseAuraHost, chooseProliferate } from './casual-counters';
import { divideDamage } from './casual-damage';
import { chooseDividedTargets } from './casual-divide';
import { chooseSparedUnchosen } from './casual-draconic';
import { chooseEntersCopy } from './casual-dragons';
import { chooseExchangeTargets } from './casual-exchange';
import { chooseTurnUpCopy, turnSelfFaceDownAnswer } from './casual-face-down';
import { chooseFightOpponent } from './casual-free';
import { chooseDevourSacrifice } from './casual-keywords';
import { laterAnswer } from './casual-later';
import { chooseArrangement } from './casual-library';
import { chooseModalTargets, chooseModesAnswer } from './casual-modes';
import { hasNoTargetToChoose, noteCancelled, noteChoice, withoutTried } from './casual-no-target';
import { guardOptionalTrigger } from './casual-optional-loop';
import { chooseOptionAnswer } from './casual-options';
import { choosePartyAnswer } from './casual-party';
import { choosePayOptionsAnswer } from './casual-pay-options';
import {
  chooseBlightCreature,
  chooseCounterHost,
  chooseCreaturesToKeep,
  chooseDifferentPowers,
  chooseEnlistCreature,
  chooseLegendToKeep,
  choosePermanentToReturn,
  choosePermanentToSacrifice,
  choosePermanentToTap,
  chooseSparedPermanent,
  chooseUntap,
  chooseUntapStep,
  chooseWaterbendTaps,
  confirmOptional,
  orderTriggersAsListed,
} from './casual-permanents';
import { choosePopulateToken } from './casual-populate';
import { choosePriorityAction, worthCasting } from './casual-priority';
import { chooseAnyNumberToSacrifice, giftAnswer } from './casual-recursion';
import { chooseNewTarget, chooseNewTargets } from './casual-redirect';
import { chooseCountersToRemove } from './casual-remove-counters';
import { chooseRingBearer } from './casual-ring';
import { chooseCardsFromZone } from './casual-search';
import { chooseSecretRevealTarget } from './casual-secret-player';
import { chooseSoulbondPartner } from './casual-soulbond';
import { chooseSuccessionCreature } from './casual-succession';
import { chooseTaken } from './casual-taken';
import { chooseTimeTravel, isTimeTravel } from './casual-time-travel';
import { chooseCrewCreatures } from './casual-vehicles';
import { chooseXAnswer, chooseXDamageTarget } from './casual-x';
import { controlledTurn } from './controlled-turn';
import { chooseForcedAttack } from './forced-attacks';
import { chooseBlocksForDefender } from './forced-blocks';
import { firstSafeAction } from './legal';
import { MIN_KEEP_SIZE } from './random-agent';

export interface CasualAgentOptions {
  readonly seed: number;
  readonly name?: string;
  /**
   * Test seam: handlers that replace the defaults for the listed decision kinds. The merged map is
   * still a full `DecisionHandlers`, so a kind can never be left without a handler.
   */
  readonly handlerOverrides?: Partial<DecisionHandlers<Action>>;
}

/** The casual answer of a targets decision. */
function chooseCasualTargets(view: GameView, d: TargetsDecision): Action {
  // No legal target for a slot that needs one: the cast or activation is cancelled (it is not chosen again this turn, `casual-no-target.ts`).
  if (hasNoTargetToChoose(d)) return { kind: 'cancel' };
  // The exile of the reveal ability of a permanent that chose a player secretly: the attacker of that player (`casual-secret-player.ts`).
  const secretTarget = chooseSecretRevealTarget(view, d);
  if (secretTarget !== null) return secretTarget;
  // The target of another player's triggered ability that this agent chooses (CR 603.3d, "of that player's choice"): what costs it least.
  if (d.forController !== undefined) return chooseForController(view, d);
  // "Exchange control of target noncreature spell and target creature" (Sudden Substitution, CR 701.12b): an opponent's spell for the agent's weakest creature.
  const exchanged = chooseExchangeTargets(view, d);
  if (exchanged !== null) return exchanged;
  // New targets for spells and abilities on the stack (CR 115.7d, Boltbender): what is aimed at the agent moves away, and the agent keeps the rest.
  const retargeted = chooseNewTargets(view, d);
  if (retargeted !== null) return retargeted;
  // The new target of a spell or ability whose target a resolving effect changes (D-181, CR 115.7a).
  const redirected = chooseNewTarget(view, d);
  if (redirected !== null) return redirected;
  // A division announced with the targets (CR 601.2d, D-145): the shares are part of the answer.
  const divided = chooseDividedTargets(view, d);
  if (divided !== null) return divided;
  // A modal spell or ability (D-114): each slot is aimed by the text of the mode it belongs to.
  const modal = chooseModalTargets(view, d);
  if (modal !== null) return { kind: 'chooseTargets', targets: modal };
  // "Deals X damage" once X is known: a creature that X kills, else the opponent (casual-x.ts).
  const aimed = chooseXDamageTarget(view, d);
  return aimed === null ? chooseTargets(view, d) : { kind: 'chooseTargets', targets: aimed };
}

/**
 * The handler per decision kind for one view. The record type makes a missing kind a compile
 * error. `draw(n)` gives a number in [0, n) for tie-breaks.
 */
export function createCasualHandlers(
  view: GameView,
  draw: (n: number) => number,
  activations: Set<string> = new Set(),
): DecisionHandlers<Action> {
  return {
    priority: (d) => {
      const action = choosePriorityAction(
        view,
        withoutTried(view, d, activations),
        draw,
        activations,
      );
      noteChoice(view, action, activations);
      return action;
    },
    mulligan: (d) => chooseMulligan(view, d, MIN_KEEP_SIZE),
    mulliganBottom: (d) => chooseCardsToLose(view, d),
    // A cancelled targets decision (nothing can be chosen, or no answer the agent would send) leaves the activation it was for out of the
    // rest of the turn (`casual-no-target.ts`, issue 638): asked again, the agent would cancel again.
    targets: (d) => {
      const action = affordableAnswer(d, chooseCasualTargets(view, d));
      if (action.kind === 'cancel') noteCancelled(activations);
      return action;
    },
    // The casting flow pays automatically, so the AI never needs to tap mana sources itself.
    payMana: () => ({ kind: 'payAuto' }),
    discard: (d) => chooseCardsToLose(view, d),
    commanderZone: () => ({ kind: 'moveToCommandZone' }),
    // CR 508.1: when another player takes part in the declaration (`attackingPlayer`, `chosenBy`), the answer is `forced-attacks.ts`'s.
    declareAttackers: (d) => chooseForcedAttack(view, d) ?? chooseAttackers(view, d),
    // CR 509.1a: when another player's creatures are the ones declared (`defender`), the blocks are chosen against them.
    declareBlockers: (d) =>
      d.defender === undefined ? chooseBlockers(view, d) : chooseBlocksForDefender(view, d),
    assignDamage: (d) => ({ kind: 'assignDamage', assignments: divideDamage(d.choices) }),
    choosePermanent: (d) =>
      isTimeTravel(d)
        ? chooseTimeTravel(view, d) // CR 701.56a: time travel
        : d.distinctPowers !== undefined
          ? chooseDifferentPowers(view, d) // CR 208.1, 608.2d: one creature of each power, the agent's own best; the rest of the powers the least valuable of an opponent's
          : d.purpose === 'fight'
            ? chooseFightOpponent(view, d) // CR 701.14, D-145: the creature the subject fights
            : d.purpose === 'ringBearer'
              ? chooseRingBearer(view, d) // CR 701.54a, D-196: the creature with the most power becomes the Ring-bearer
              : d.purpose === 'moveCounters'
                ? { kind: 'choosePermanents', objects: [] } // CR 122.1, issue 230: the AI keeps the counters where they are (it never moves one)
                : d.purpose === 'amass'
                  ? chooseAmassArmy(view, d) // CR 701.47a, D-367: the Army with the most power gets the counters
                  : d.purpose === 'bolster' || d.purpose === 'distributeCounters'
                    ? chooseBolsterCreature(view, d) // CR 701.39a: of the creatures tied for least toughness, the one with the most power gets the counters; CR 608.2d (Vastwood Hydra): each counter of a division goes to the creature with the most power
                    : d.purpose === 'populate' || d.purpose === 'copyTrigger'
                      ? choosePopulateToken(view, d) // CR 701.36a, D-639; Twilight Diviner (CR 603.2c): the creature that makes the best copy
                      : d.purpose === 'attach'
                        ? chooseAttachments(view, d) // CR 701.3, Cass, Ardenn: all of them to the agent's own permanent or an opponent player, none otherwise
                        : d.purpose === 'untap'
                          ? chooseUntapStep(view, d) // CR 502.3, D-125: untap everything, but what an effect needs tapped
                          : d.purpose === 'legendRule'
                            ? chooseLegendToKeep(view, d)
                            : d.purpose === 'conniveOrder'
                              ? { kind: 'choosePermanents', objects: d.legal.slice(0, 1) } // CR 701.50c, D-223: every permanent connives; the first listed goes first
                              : d.purpose === 'turnUpCopy'
                                ? chooseTurnUpCopy(view, d) // CR 708.11 (Vesuvan Shapeshifter): the creature a permanent copies as it is turned face up, or none when it is no better as it is
                                : d.purpose === 'entersCopy' ||
                                    d.purpose === 'entersCopyOther' ||
                                    d.purpose === 'cipher'
                                  ? chooseEntersCopy(view, d) // CR 707.9, D-151: the creature an artifact enters as a copy of; The Mimeoplasm (CR 707.9b): the best creature card, then the next best for the counters; Cipher (CR 702.99): the strongest creature carries the card
                                  : d.purpose === 'entersRemoveCounters'
                                    ? chooseCountersToRemove(view, d) // CR 614.12, 122.1, Sin: the opponents' counters come off, the agent's own only when they hurt it
                                    : d.purpose === 'devour'
                                      ? chooseDevourSacrifice(view, d) // CR 702.82a, D-185: the tokens given up for counters, often none
                                      : d.purpose === 'crew'
                                        ? chooseCrewCreatures(view, d)
                                        : d.purpose === 'untapChoice' || d.purpose === 'untapCost'
                                          ? chooseUntap(view, d) // CR 701.26a, D-216: "Untap up to three lands", the agent's own; CR 701.26b: the creatures untapped for a cost, the ones it values most
                                          : d.purpose === 'waterbendCost'
                                            ? chooseWaterbendTaps(d) // CR 701.67a: pay in mana when it can, else tap the most the engine offers
                                            : d.purpose === 'spare'
                                              ? chooseSparedPermanent(view, d) // D-231: the permanents Tragic Arrogance keeps
                                              : d.purpose === 'effect'
                                                ? // CR 701.3 (Breath of Fury): a host for the Aura the decision is about (`subject`).
                                                  d.subject !== undefined
                                                  ? chooseAuraHost(view, d)
                                                  : d.counter !== undefined
                                                    ? chooseCounterHost(view, d) // CR 122.1 (Eye of Doom): the permanent that gets the counter
                                                    : (chooseTaken(view, d) ?? // Expropriate: the most valuable permanent to gain control of
                                                      chooseChampion(view, d) ?? // CR 702.72a: the permanent exiled to keep the creature
                                                      chooseSparedUnchosen(view, d) ??
                                                      chooseSuccessionCreature(view, d) ?? // Order of Succession: the creature it gains
                                                      choosePermanentToReturn(view, d))
                                                : d.purpose === 'enlist'
                                                  ? chooseEnlistCreature(view, d) // CR 702.154a: the creature tapped for the attacker's +X/+0
                                                  : d.purpose === 'tap'
                                                    ? choosePermanentToTap(view, d) // D-133: the permanents tapped for a cost
                                                    : d.purpose === 'blight'
                                                      ? chooseBlightCreature(view, d) // D-407: the creature that gets the -1/-1 counters of a blight cost
                                                      : d.purpose === 'removeCountersCost' ||
                                                          d.purpose === 'exileCost'
                                                        ? choosePermanentToSacrifice(view, d) // CR 118.3, 122.1: the counter comes off the permanent the agent values least; Primordial Mist: the permanent it gives up for the cost is the one it values least
                                                        : d.purpose === 'proliferate'
                                                          ? chooseProliferate(view, d) // CR 701.34a, D-149: the permanents and players that get another counter
                                                          : d.purpose === 'auraHost'
                                                            ? chooseAuraHost(view, d) // CR 303.4f, D-149: what an Aura that enters by an effect enchants
                                                            : d.purpose === 'soulbond'
                                                              ? chooseSoulbondPartner(view, d) // CR 702.95a, D-286: always pair, with the strongest creature
                                                              : d.purpose === 'keep'
                                                                ? chooseCreaturesToKeep(view, d) // CR 608.2d, Slaughter the Strong: the creatures it keeps within the total power
                                                                : d.min === 0
                                                                  ? chooseAnyNumberToSacrifice(
                                                                      view,
                                                                      d,
                                                                    ) // D-135: "sacrifice any number of other permanents"
                                                                  : choosePermanentToSacrifice(
                                                                      view,
                                                                      d,
                                                                    ),
    chooseCards: (d) => chooseCardsFromZone(view, d),
    arrangeCards: (d) => chooseArrangement(view, d),
    orderTriggers: (d) => orderTriggersAsListed(d),
    // A "you may" of a trigger that keeps coming back in one turn is declined after a while, so an optional loop ends (casual-optional-loop.ts).
    confirmOptional: (d) =>
      guardOptionalTrigger(
        view,
        d,
        giftAnswer(view, d) ?? // D-135: Gift
          conspireAnswer(view, d) ?? // CR 702.78a: Conspire
          turnSelfFaceDownAnswer(view, d) ?? // CR 708.11: the agent keeps the copy it made as the permanent was turned face up
          upkeepAnswer(view, d) ??
          laterAnswer(view, d, worthCasting) ??
          wardDiscardAnswer(view, d) ??
          confirmOptional(d, view),
        activations,
      ),
    chooseOption: (d) => chooseOptionAnswer(view, d),
    // CR 107.3a (D-103): the most X that is worth paying, see casual-x.ts.
    chooseX: (d) => chooseXAnswer(view, d),
    // CR 700.2 (D-114): the set of modes whose text is worth most on this board, see casual-modes.ts.
    chooseModes: (d) => chooseModesAnswer(view, d),
    // CR 601.2f-h (D-120): the creatures and artifacts to tap and the cards to exile for a spell's cost,
    // the ones it wants to keep left out, see casual-pay-options.ts.
    choosePayOptions: (d) => choosePayOptionsAnswer(view, d),
    // CR 700.8d (Stick Together): the party that keeps the creatures it values most, see casual-party.ts.
    chooseParty: (d) => choosePartyAnswer(view, d),
  };
}

export class CasualAgent implements Agent {
  readonly name: string;
  private rng: RngState;
  private readonly overrides: Partial<DecisionHandlers<Action>>;
  private readonly fallbackList: FallbackRecord[] = [];
  /** Abilities activated in the priority window they were activated in (casual-activations.ts). */
  private readonly activations = new Set<string>();

  constructor(options: CasualAgentOptions) {
    this.name = options.name ?? `casual#${options.seed}`;
    this.rng = createRng(options.seed);
    this.overrides = options.handlerOverrides ?? {};
  }

  get fallbacks(): readonly FallbackRecord[] {
    return this.fallbackList;
  }

  /** The full handler record for a view, exposed so tests can check it covers every kind. */
  decisionHandlers(view: GameView): DecisionHandlers<Action> {
    return {
      ...createCasualHandlers(view, (n) => this.draw(n), this.activations),
      ...this.overrides,
    };
  }

  private draw(maxExclusive: number): number {
    const [value, next] = nextInt(this.rng, maxExclusive);
    this.rng = next;
    return value;
  }

  decide(view: GameView, decision: PendingDecision, ctx: DecideContext): Promise<Action> {
    const held = controlledTurn(view, decision);
    if (held !== null) {
      return held.action === null
        ? this.decide(held.view, held.decision, ctx)
        : Promise.resolve(held.action);
    }
    try {
      return Promise.resolve(handleDecision(decision, this.decisionHandlers(view)));
    } catch (error) {
      this.fallbackList.push({
        decisionKind: decision.kind,
        message: error instanceof Error ? error.message : String(error),
      });
      return Promise.resolve(firstSafeAction(decision));
    }
  }
}
