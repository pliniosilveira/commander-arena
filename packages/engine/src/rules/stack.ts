/**
 * Resolving the top object of the stack (CR 405.5, 608).
 *
 * - CR 608.2b: targets are checked again; if every target is illegal the spell does not resolve
 *   ("fizzles"); if only some are, it resolves and does as much as possible without them.
 * - CR 608.2c-d: effects run in written order, one instruction at a time, so the engine can stop for
 *   a decision (CR 903.9b) and continue from the same place.
 * - CR 608.2n: a resolved instant or sorcery goes to its owner's graveyard; a permanent spell
 *   becomes a permanent (CR 608.3). An Adventure that resolves is exiled instead (CR 715.3d).
 */

import { overloadedText } from '../ast/overload';
import type { Ability } from '../ast/types';
import { COLORS, isPermanentType, type PartyType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getObject, getSeat, patchObject } from '../state/ops';
import type { ChosenValues, GameState, Instruction, ResolutionContext } from '../state/types';
import { recordActionTaken, recordResolution } from './action-taken';
import { attachEntered, attachEnteredToPlayer, auraTargetSpec, ENCHANT_TARGET_ID } from './attach';
import { withAttachAnswer } from './attach-answers';
import { awakenCountersOf, awakenEffect } from './awaken';
import { runCascade } from './cascade';
import { runCastCard } from './cast-card';
import { runCastExiled } from './cast-exiled';
import { runCastFree } from './cast-free';
import { giftEffectOf } from './cast-gift';
import { splicedEffectsOf } from './cast-splice';
import { runChangeTarget } from './change-target';
import { DECLINE_OPTION } from './choose-one';
import { asksWhichOpponent } from './choose-opponent';
import { cipherCandidates, ciphers, encodeOn } from './cipher';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { spellCouldTargetCheck } from './copy-candidates';
import { runCopySpell } from './copy-spell';
import { derive } from './derive';
import {
  BLITZ_SACRIFICE_ABILITY,
  DASH_RETURN_ABILITY,
  FLASH_SACRIFICE_ABILITY,
  WARP_EXILE_ABILITY,
} from './derive-alt';
import { mayDiscardToTop } from './discard-redirect';
import { dungeonChosen, roomChosen } from './dungeon';
import { shuffleLibrary } from './effect-support';
import { runInstruction } from './effects';
import { enterAttackingLikeReturned } from './enter-attacking';
import { exiledAsItResolves, returnExiledSpell } from './exile-on-resolve';
import { faceDownBy, isFaceDown } from './face-down';
import { isAdventureSpell, isOmenSpell } from './layouts';
import { faceOf, targetSpecsOf } from './legality';
import { discardOne } from './madness';
import { millOfferImpossible } from './mill-offer';
import { chosenEffect, modalOfObject } from './modes';
import { mergeOnto, mergeRefusal, mutatePositionDecision } from './mutate';
import { mutateTargetOf } from './mutate-target';
import { paradigmCard, paradigms, paradigmTrigger } from './paradigm';
import { runPayAmount } from './pay-amount';
import type { ManualTap } from './pay-manual';
import { runPayTogether } from './pay-together';
import {
  acceptUnless,
  blightUnless,
  declineUnless,
  discardUnless,
  payUnlessMana,
  putExileUnless,
  runCounterUnlessPays,
  sacrificeUnless,
  type UnlessAnswer,
  waterbendUnless,
} from './pay-unless';
import { cardTypeOfAnswer, colorOfAnswer } from './protection-choice';
import { rebounds, reboundTrigger } from './rebound';
import { runChooseNewTargets } from './retarget';
import { cantBeSacrificed } from './sacrifice-prevention';
import { finalChapterOf } from './saga';
import { stillLegalTargets } from './select';
import { setPending } from './set-pending';
import { afterInstruction, handOn, runChooseStandIn } from './stand-in';
import type { StepOutcome } from './step-outcome';
import { TIME_COUNTER } from './time-counter';
import { collectTriggers } from './triggers';
import { tallyCast } from './vote-options';
import { moveObject } from './zones';

/**
 * What a resolution did. Its `events` have all been checked for triggers already (CR 603.2, 603.10): `continueResolution` checks them
 * as the resolution goes, against the game as it is right after each instruction of the text, so the flow after it does not check them again.
 */
/** Whether the triggered ability says it resolves even with its target illegal (an exception to CR 608.2b: `exchangeControl.resolvesWithIllegalTarget`, its first instruction). */
function resolvesWithIllegalTarget(ability: Ability | null): boolean {
  if (ability?.kind !== 'triggered') return false;
  const first = ability.effect.kind === 'sequence' ? ability.effect.effects[0] : ability.effect;
  return first?.kind === 'exchangeControl' && first.resolvesWithIllegalTarget === true;
}

export interface ResolveOutcome {
  readonly state: GameState;
  readonly events: GameEvent[];
  /** True when resolution stopped to ask a decision and must be continued afterwards. */
  readonly paused: boolean;
}

export function resolveTop(input: GameState): ResolveOutcome {
  const id = input.stack[input.stack.length - 1];
  if (id === undefined) return { state: input, events: [], paused: false };
  const obj = getObject(input, id);
  const events: GameEvent[] = [];

  // CR 603.4: a triggered ability with an intervening "if" checks the condition again as it
  // resolves; if it is false then, the ability is removed from the stack and does nothing.
  const ability0 = obj.stack?.ability ?? null;
  if (
    ability0?.kind === 'triggered' &&
    ability0.interveningIf !== undefined &&
    !evaluateCondition(input, ability0.interveningIf, {
      controller: controllerOf(input, obj),
      source: obj.stack?.source ?? id,
      spellCouldTarget: spellCouldTargetCheck(
        input,
        controllerOf(input, obj),
        obj.stack?.source ?? id,
        obj.stack?.triggerSubject,
      ),
      ...(obj.stack?.triggerSubject === undefined
        ? {}
        : { triggerSubject: obj.stack.triggerSubject }),
      ...(obj.stack?.triggerPlayer === undefined ? {} : { triggerPlayer: obj.stack.triggerPlayer }),
      ...(obj.stack?.triggerAttackedAt === undefined
        ? {}
        : { triggerAttackedAt: obj.stack.triggerAttackedAt }),
      ...(obj.stack?.triggerAttacked === undefined
        ? {}
        : { triggerAttacked: obj.stack.triggerAttacked }),
      ...(obj.stack?.triggerDamagedObject === undefined
        ? {}
        : { triggerDamagedObject: obj.stack.triggerDamagedObject }),
    })
  ) {
    events.push({ kind: 'fizzled', object: id, reason: 'interveningIf' });
    const removed = moveObject(input, { object: id, to: 'graveyard' });
    if (removed.kind === 'done') return noted(removed.state, [...events, ...removed.events]);
    return noted(input, events);
  }

  const specs = targetSpecsOf(input, obj);
  const chosen = obj.stack?.chosenTargets ?? [];
  // For an ability, "this" is the permanent it belongs to, which may be gone (CR 113.7a, 608.2b).
  const ctx = {
    controller: controllerOf(input, obj),
    source: obj.stack?.source ?? id,
    // D-151: "target artifact that opponent controls" is read against the player of the event.
    ...(obj.stack?.triggerPlayer === undefined ? {} : { triggerPlayer: obj.stack.triggerPlayer }),
    // D-230: "mana value X or less, where X is the damage dealt" is read again as the ability resolves.
    ...(obj.stack?.triggerDamage === undefined ? {} : { triggerDamage: obj.stack.triggerDamage }),
    ...(obj.stack?.triggerDamaged === undefined
      ? {}
      : { triggerDamaged: obj.stack.triggerDamaged }),
    ...(obj.stack?.triggerTargetCount === undefined
      ? {}
      : { triggerTargetCount: obj.stack.triggerTargetCount }),
    // CR 508.6, 608.2b (Echoing Assault): "attacking that player" is read again as the ability resolves, against the player the trigger was about.
    ...(obj.stack?.triggerAttacked === undefined
      ? {}
      : { triggerAttacked: obj.stack.triggerAttacked }),
    // CR 603.12, 608.2b: "target creature card exiled this way" of a reflexive ability is read again as it resolves.
    ...(obj.stack?.movedBefore === undefined ? {} : { moved: obj.stack.movedBefore }),
    // CR 608.2b: "mana value less than or equal to that spell's mana value" is read again as the ability resolves.
    ...(obj.stack?.triggerSubject === undefined
      ? {}
      : { triggerSubject: obj.stack.triggerSubject }),
    // CR 107.3a, 608.2b: "target Saga card with mana value X" is read again as the ability resolves, with the X announced for it.
    ...(obj.stack?.x === undefined || obj.stack.x === null ? {} : { x: obj.stack.x }),
  };
  const legal = stillLegalTargets(input, specs, chosen, ctx);

  // CR 702.103e (bestow, rules text not checked): a bestow spell whose target is illegal is not countered: it resolves as a creature spell.
  // CR 702.140b (mutate): so is a mutating creature spell whose target is illegal: it ceases to be a mutating creature spell and resolves as a creature spell.
  if (
    specs.length > 0 &&
    chosen.length > 0 &&
    legal.length === 0 &&
    // Gilded Drake: "This ability still resolves if its target becomes illegal."
    !resolvesWithIllegalTarget(obj.stack?.ability ?? null) &&
    obj.stack?.alt !== 'bestow' &&
    obj.stack?.alt !== 'mutate'
  ) {
    // CR 608.2b: all targets are illegal, so the spell doesn't resolve.
    events.push({ kind: 'fizzled', object: id });
    const moved = moveObject(input, { object: id, to: 'graveyard' });
    if (moved.kind === 'done') return noted(moved.state, [...events, ...moved.events]);
    return noted(input, events);
  }

  // CR 113.7a, 602.2a, 603.3: an ability on the stack has its own text, whatever became of its source.
  const ability = obj.stack?.ability ?? null;
  // CR 702.122e: "Whenever [this Vehicle] becomes crewed" means "Whenever a crew ability of [this Vehicle] resolves": the ability whose cost taps creatures for their total power.
  if (
    ability?.kind === 'activated' &&
    obj.stack?.source != null &&
    ability.cost.some((c) => c.kind === 'tapCreatures')
  ) {
    events.push({ kind: 'becameCrewed', object: obj.stack.source });
  }
  // A modal spell or ability runs the effects of the modes chosen for it, in printed order (CR 700.2, 608.2c).
  // CR 702.96a: a spell cast for its overload cost has the text with "each" for "target" (D-121).
  const printedText = faceOf(input, obj)?.spell;
  const spellText =
    obj.stack?.alt === 'overload' && ability === null ? overloadedText(printedText) : printedText;
  const modal = modalOfObject(obj, spellText);
  const printedEffect =
    modal !== null
      ? chosenEffect(modal, obj.stack?.chosenModes ?? [])
      : ability
        ? ability.effect
        : spellText?.effect;
  // CR 702.113a (Awaken): a spell cast for its awaken cost also puts the counters on the land and animates it, after the rest of its text.
  const awakenCounters =
    obj.stack?.alt === 'awaken' && ability === null ? awakenCountersOf(faceOf(input, obj)) : null;
  const effect: typeof printedEffect =
    awakenCounters === null
      ? printedEffect
      : {
          kind: 'sequence',
          effects: [
            ...(printedEffect === undefined ? [] : [printedEffect]),
            awakenEffect(awakenCounters),
          ],
        };
  // CR 702.47c, 612.10: a spell with cards spliced onto it has their rules text after its own, in the order the caster chose (CR 702.47b). The text names no target (`validateCard`), so
  // what the spliced text does is read with this spell as its source.
  const splicedEffects = ability === null ? splicedEffectsOf(input, obj) : [];
  const withSplice: typeof effect =
    splicedEffects.length === 0
      ? effect
      : {
          kind: 'sequence',
          effects: [...(effect === undefined ? [] : [effect]), ...splicedEffects],
        };
  // CR 702.174b, 702.174j (D-135): "If this spell's gift cost was paid, the chosen player draws a card", before every other
  // effect of an instant or sorcery. A permanent has the same effect as an enters trigger instead (`derive-keywords.ts`).
  const giftFirst = ability === null ? giftEffectOf(input, obj) : null;
  const withGift: typeof effect =
    giftFirst === null
      ? withSplice
      : {
          kind: 'sequence',
          effects: [giftFirst, ...(withSplice === undefined ? [] : [withSplice])],
        };
  const queue: Instruction[] = withGift ? [{ kind: 'effect', effect: withGift }] : [];
  // CR 702.174c: a player gives a gift as an instant or sorcery they control whose gift cost was paid resolves, or as the gift triggered ability of a permanent
  // they control resolves, whatever the gift turns out to do.
  if (giftFirst !== null || (ability?.kind === 'triggered' && ability.giftAbility === true)) {
    events.push({ kind: 'giftGiven', seat: controllerOf(input, obj), object: id });
  }
  // CR 603.5: "you may": the controller answers when the ability resolves, before anything else.
  if (ability?.kind === 'triggered' && ability.optional) {
    // CR 701.17b: "you may mill two cards" with fewer in the library can't be chosen, so nothing is asked.
    if (millOfferImpossible(input, controllerOf(input, obj), ability.effect)) queue.length = 0;
    else queue.unshift({ kind: 'confirmOptional', answer: null });
  }
  // CR 603.2h (D-256): "Do this only once each turn": the action is taken as the ability begins, or, with "you may", when it is accepted.
  const begun: GameState = recordResolution(
    ability?.kind === 'triggered' && ability.optional ? input : recordActionTaken(input, id),
    id,
  );
  const state: GameState = {
    ...begun,
    resolution: {
      object: id,
      source: obj.stack?.source ?? id,
      controller: controllerOf(input, obj),
      queue,
      legalTargets: legal,
      ...(obj.stack?.triggerSubject === undefined
        ? {}
        : { triggerSubject: obj.stack.triggerSubject }),
      ...(obj.stack?.sacrificedAsCost === undefined
        ? {}
        : { costSacrificed: obj.stack.sacrificedAsCost }),
      ...(obj.stack?.discardedAsCost === undefined
        ? {}
        : { costDiscarded: obj.stack.discardedAsCost }),
      ...(obj.stack?.returnedAsCost === undefined
        ? {}
        : { costReturned: obj.stack.returnedAsCost }),
      ...(obj.stack?.sacrificedBefore === undefined
        ? {}
        : { sacrificed: obj.stack.sacrificedBefore }),
      ...(obj.stack?.tappedPowerAsCost === undefined
        ? {}
        : { costTappedPower: obj.stack.tappedPowerAsCost }),
      ...(obj.stack?.countersRemovedAsCost === undefined
        ? {}
        : { costCountersRemoved: obj.stack.countersRemovedAsCost }),
      // CR 706.2, 602.2b (Clay Golem): the die the cost rolled is "the result" the effect reads, as a die rolled by the effect would be.
      ...(obj.stack?.dieRolledAsCost === undefined ? {} : { dieResult: obj.stack.dieRolledAsCost }),
      ...(obj.stack?.exiledAsCost === undefined ? {} : { costExiled: obj.stack.exiledAsCost }),
      ...(obj.stack?.returnedAttack === undefined
        ? {}
        : { costReturnedAttack: obj.stack.returnedAttack }),
      ...(obj.stack?.triggerCards === undefined ? {} : { triggerCards: obj.stack.triggerCards }),
      // CR 701.38a (Erestor of the Council): a `votingFinished` ability reads the vote that finished as if it had just been made.
      ...(obj.stack?.triggerVotes === undefined
        ? {}
        : { voteCast: obj.stack.triggerVotes, votes: tallyCast(obj.stack.triggerVotes) }),
      ...(obj.stack?.thisWayBefore === undefined ? {} : { thisWay: obj.stack.thisWayBefore }),
      // Issue 89: a reflexive ability that carries what the resolution before it made (`moved`, the Inkling token of "create a token. When you do, ... attached to that token").
      ...(obj.stack?.movedBefore === undefined ? {} : { lastMoved: obj.stack.movedBefore }),
      // CR 400.7, 608.2h (Curie, Emergent Intelligence): the permanents an exile cost put into exile, by the ids they had on the battlefield, which `movedFrom` reads as they last were.
      ...(obj.stack?.movedBefore === undefined || obj.stack.returnedAsCost === undefined
        ? {}
        : { lastMovedFrom: obj.stack.returnedAsCost }),
      // CR 603.12, 608.2h (Yannik): a reflexive ability that carries what the resolution before it moved, as it last existed where it was.
      ...(obj.stack?.movedFromBefore === undefined
        ? {}
        : { lastMovedFrom: obj.stack.movedFromBefore }),
      ...(obj.stack?.triggerPlayer === undefined ? {} : { triggerPlayer: obj.stack.triggerPlayer }),
      ...(obj.stack?.triggerDamage === undefined ? {} : { triggerDamage: obj.stack.triggerDamage }),
      ...(obj.stack?.triggerDamaged === undefined
        ? {}
        : { triggerDamaged: obj.stack.triggerDamaged }),
      ...(obj.stack?.triggerTargetCount === undefined
        ? {}
        : { triggerTargetCount: obj.stack.triggerTargetCount }),
      ...(obj.stack?.triggerAttacked === undefined
        ? {}
        : { triggerAttacked: obj.stack.triggerAttacked }),
      ...(obj.stack?.triggerAttackers === undefined
        ? {}
        : { triggerAttackers: obj.stack.triggerAttackers }),
      ...(obj.stack?.triggerAttackedAt === undefined
        ? {}
        : { triggerAttackedAt: obj.stack.triggerAttackedAt }),
      ...(obj.stack?.triggerDamagedObject === undefined
        ? {}
        : { triggerDamagedObject: obj.stack.triggerDamagedObject }),
    },
  };
  return continueResolution(state, events);
}

/** A resolution that is over, with the triggers of its events noted (CR 603.2). */
function noted(state: GameState, events: GameEvent[]): ResolveOutcome {
  return { state: collectTriggers(state, events), events, paused: false };
}

/**
 * Runs the queue until it is empty or an instruction needs a decision.
 *
 * Triggers are checked as the resolution goes (CR 603.2, 603.10: against the objects as they are right after the event): when an instruction
 * of a `sequence` is about to run (a `step`, CR 608.2c), when the resolution pauses and when it is over, the events not yet checked are checked
 * against the game as it is then. So a permanent that entered is looked at before a later instruction changes it (CR 603.6a), an intervening
 * "if" is read when its event happened (CR 603.4), a delayed trigger made by a later instruction does not see the events before it (CR 603.7a),
 * a state true for a moment between two instructions triggers (CR 603.8), and permanents that leave in separate instructions do not see each
 * other leave (CR 603.10a). The events of one instruction stay together: the moves it leaves in the queue are one event (destroy all, CR 603.2c).
 * `events` (those that led here, not yet checked) are checked with the first instruction's.
 */
export function continueResolution(input: GameState, events: GameEvent[] = []): ResolveOutcome {
  let state = input;
  // The events before this index have been checked for triggers.
  let checked = 0;
  const noteSoFar = (at: GameState): GameState => {
    if (checked === events.length) return at;
    const next = collectTriggers(at, events.slice(checked));
    checked = events.length;
    return next;
  };
  for (let guard = 0; guard < 100_000; guard += 1) {
    const res = state.resolution;
    if (!res) return { state: noteSoFar(state), events, paused: false };
    const head = res.queue[0];
    if (head === undefined) return finish(state, events, noteSoFar);
    // CR 608.2c, 603.2: the instructions before this one are done; what they did triggers now, before this one changes the game.
    if (head.kind === 'effect' && head.step === true) state = noteSoFar(state);
    // "Counter it unless its controller pays" needs the mana engine, which effects.ts cannot import
    // (the mana engine runs effects), so the stack runs that instruction itself. So does Cascade, which
    // asks whether the card found can be cast (`rules/legality.ts`, which reaches the mana engine too). Copying a spell
    // reads the target slots of the spell it copies (`rules/legality.ts` too).
    const out =
      head.kind === 'counterUnlessPays' || head.kind === 'unlessPays'
        ? runCounterUnlessPays(state, res, head)
        : head.kind === 'payTogether'
          ? runPayTogether(state, res, head)
          : head.kind === 'payAmount'
            ? runPayAmount(state, res, head) // D-151: "pay any amount of {R}" asks the mana engine, which this module may import
            : head.kind === 'cascade'
              ? runCascade(state, res, head)
              : head.kind === 'castExiled'
                ? runCastExiled(state, res, head)
                : head.kind === 'copySpell'
                  ? runCopySpell(state, res, head)
                  : head.kind === 'changeTarget'
                    ? runChangeTarget(state, res, head)
                    : head.kind === 'chooseNewTargets'
                      ? runChooseNewTargets(state, res, head)
                      : head.kind === 'castFree'
                        ? runCastFree(state, res, head)
                        : head.kind === 'castCard'
                          ? runCastCard(state, res, head)
                          : head.kind === 'chooseStandIn'
                            ? runChooseStandIn(state, res, head)
                            : runInstruction(state, res, head, res.legalTargets);
    if (out.needs) {
      // CR 800.4g: a choice asked of a player who has left the game is made by another player, whom the controller chooses first (rules/stand-in.ts).
      const handed = handOn(state, res, out.needs);
      if (handed?.kind === 'choose') {
        state = { ...state, resolution: { ...res, queue: [handed.instruction, ...res.queue] } };
        continue;
      }
      // A player must answer (CR 903.9b, 608.2d, 603.5); the instruction stays at the head of the
      // queue. What triggered so far is noted now, because these events are not scanned again.
      return {
        state: setPending(noteSoFar(state), handed === null ? out.needs : handed.decision),
        events,
        paused: true,
      };
    }
    state = {
      ...out.state,
      resolution: {
        ...res,
        queue: [...out.front, ...res.queue.slice(1)],
        ...(out.forgetDiscarded === true && res.thisWay !== undefined
          ? { thisWay: { ...res.thisWay, discarded: 0 } }
          : {}),
        ...(out.lastMoved === undefined
          ? {}
          : { lastMoved: out.lastMoved, lastMovedFrom: out.lastMovedFrom ?? [] }),
        ...exiledBy(out),
        ...(out.milledCards === undefined ? {} : { milledCards: out.milledCards }),
        ...(out.revealedCards === undefined
          ? {}
          : { revealedCards: [...(res.revealedCards ?? []), ...out.revealedCards] }),
        ...(out.createdTokens === undefined ? {} : { createdTokens: out.createdTokens }),
        ...(out.definedX === undefined ? {} : { definedX: out.definedX }),
        // D-177: the permanents sacrificed, for "that creature's power" in the same resolution and in a reflexive ability.
        ...(out.sacrificed === undefined
          ? {}
          : { sacrificed: [...(res.sacrificed ?? []), ...out.sacrificed] }),
        ...(out.lifeLost === undefined ? {} : { lifeLost: (res.lifeLost ?? 0) + out.lifeLost }),
        // D-194: the tally of a vote that is finished, for "twice the number of profit votes" (a later vote of the resolution replaces it).
        ...(out.votes === undefined ? {} : { votes: out.votes }),
        // CR 701.38a: who voted for what, for the amounts and selectors that read the votes of a player.
        ...(out.voteCast === undefined ? {} : { voteCast: out.voteCast }),
        ...(out.secretNumbers === undefined ? {} : { secretNumbers: out.secretNumbers }),
        // D-131: what this instruction did, for "for each creature sacrificed this way" and the like.
        ...(out.thisWay === undefined
          ? {}
          : {
              thisWay: {
                sacrificed: (res.thisWay?.sacrificed ?? 0) + (out.thisWay.sacrificed ?? 0),
                sacrificedOwn: (res.thisWay?.sacrificedOwn ?? 0) + (out.thisWay.sacrificedOwn ?? 0),
                destroyed: (res.thisWay?.destroyed ?? 0) + (out.thisWay.destroyed ?? 0),
                exiledNonland: (res.thisWay?.exiledNonland ?? 0) + (out.thisWay.exiledNonland ?? 0),
                returned: (res.thisWay?.returned ?? 0) + (out.thisWay.returned ?? 0),
                exiledCreatures:
                  (res.thisWay?.exiledCreatures ?? 0) + (out.thisWay.exiledCreatures ?? 0),
                exiledCreaturesLeft:
                  (res.thisWay?.exiledCreaturesLeft ?? 0) + (out.thisWay.exiledCreaturesLeft ?? 0),
                exiledCreatureCards:
                  (res.thisWay?.exiledCreatureCards ?? 0) + (out.thisWay.exiledCreatureCards ?? 0),
                // Left out until there is some, so the state of every game that never exiles off a library is what it was.
                ...(res.thisWay?.exiledTopLandCards === undefined &&
                out.thisWay.exiledTopLandCards === undefined
                  ? {}
                  : {
                      exiledTopLandCards:
                        (res.thisWay?.exiledTopLandCards ?? 0) +
                        (out.thisWay.exiledTopLandCards ?? 0),
                    }),
                ...(res.thisWay?.exiledTopNonlandCards === undefined &&
                out.thisWay.exiledTopNonlandCards === undefined
                  ? {}
                  : {
                      exiledTopNonlandCards:
                        (res.thisWay?.exiledTopNonlandCards ?? 0) +
                        (out.thisWay.exiledTopNonlandCards ?? 0),
                    }),
                exiledArtifactOrLandCards:
                  (res.thisWay?.exiledArtifactOrLandCards ?? 0) +
                  (out.thisWay.exiledArtifactOrLandCards ?? 0),
                destroyedOwnCreatures:
                  (res.thisWay?.destroyedOwnCreatures ?? 0) +
                  (out.thisWay.destroyedOwnCreatures ?? 0),
                destroyedOwnNontoken:
                  (res.thisWay?.destroyedOwnNontoken ?? 0) +
                  (out.thisWay.destroyedOwnNontoken ?? 0),
                destroyedNontokenCreatures:
                  (res.thisWay?.destroyedNontokenCreatures ?? 0) +
                  (out.thisWay.destroyedNontokenCreatures ?? 0),
                destroyedNonartifactCreatures:
                  (res.thisWay?.destroyedNonartifactCreatures ?? 0) +
                  (out.thisWay.destroyedNonartifactCreatures ?? 0),
                destroyedValue:
                  (res.thisWay?.destroyedValue ?? 0) + (out.thisWay.destroyedValue ?? 0),
                playersDrew: (res.thisWay?.playersDrew ?? 0) + (out.thisWay.playersDrew ?? 0),
                tapped: (res.thisWay?.tapped ?? 0) + (out.thisWay.tapped ?? 0),
                discarded: (res.thisWay?.discarded ?? 0) + (out.thisWay.discarded ?? 0),
                milledValue: (res.thisWay?.milledValue ?? 0) + (out.thisWay.milledValue ?? 0),
                milledCreature:
                  (res.thisWay?.milledCreature ?? 0) + (out.thisWay.milledCreature ?? 0),
                milledLand: (res.thisWay?.milledLand ?? 0) + (out.thisWay.milledLand ?? 0),
                discardedCreature:
                  (res.thisWay?.discardedCreature ?? 0) + (out.thisWay.discardedCreature ?? 0),
                discardedNoncreature:
                  (res.thisWay?.discardedNoncreature ?? 0) +
                  (out.thisWay.discardedNoncreature ?? 0),
                discardedInstantOrSorcery:
                  (res.thisWay?.discardedInstantOrSorcery ?? 0) +
                  (out.thisWay.discardedInstantOrSorcery ?? 0),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.discardedNonland === undefined &&
                out.thisWay.discardedNonland === undefined
                  ? {}
                  : {
                      discardedNonland:
                        (res.thisWay?.discardedNonland ?? 0) + (out.thisWay.discardedNonland ?? 0),
                    }),
                ...(res.thisWay?.discardedLand === undefined &&
                out.thisWay.discardedLand === undefined
                  ? {}
                  : {
                      discardedLand:
                        (res.thisWay?.discardedLand ?? 0) + (out.thisWay.discardedLand ?? 0),
                    }),
                ...(res.thisWay?.discardedArtifact === undefined &&
                out.thisWay.discardedArtifact === undefined
                  ? {}
                  : {
                      discardedArtifact:
                        (res.thisWay?.discardedArtifact ?? 0) +
                        (out.thisWay.discardedArtifact ?? 0),
                    }),
                ...(res.thisWay?.landCardsToGraveyard === undefined &&
                out.thisWay.landCardsToGraveyard === undefined
                  ? {}
                  : {
                      landCardsToGraveyard:
                        (res.thisWay?.landCardsToGraveyard ?? 0) +
                        (out.thisWay.landCardsToGraveyard ?? 0),
                    }),
                ...(res.thisWay?.phasedOutCreatures === undefined &&
                out.thisWay.phasedOutCreatures === undefined
                  ? {}
                  : {
                      phasedOutCreatures:
                        (res.thisWay?.phasedOutCreatures ?? 0) +
                        (out.thisWay.phasedOutCreatures ?? 0),
                    }),
                ...(res.thisWay?.returnedToHand === undefined &&
                out.thisWay.returnedToHand === undefined
                  ? {}
                  : {
                      returnedToHand:
                        (res.thisWay?.returnedToHand ?? 0) + (out.thisWay.returnedToHand ?? 0),
                    }),
                ...(res.thisWay?.returnedToHandOwnNontoken === undefined &&
                out.thisWay.returnedToHandOwnNontoken === undefined
                  ? {}
                  : {
                      returnedToHandOwnNontoken:
                        (res.thisWay?.returnedToHandOwnNontoken ?? 0) +
                        (out.thisWay.returnedToHandOwnNontoken ?? 0),
                    }),
                ...(res.thisWay?.countersPut === undefined && out.thisWay.countersPut === undefined
                  ? {}
                  : {
                      countersPut: (res.thisWay?.countersPut ?? 0) + (out.thisWay.countersPut ?? 0),
                    }),
                ...(res.thisWay?.countersPutOn === undefined &&
                out.thisWay.countersPutOn === undefined
                  ? {}
                  : {
                      countersPutOn: mergePutOn(
                        res.thisWay?.countersPutOn,
                        out.thisWay.countersPutOn,
                      ),
                    }),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.destroyedObjects === undefined &&
                out.thisWay.destroyedObjects === undefined
                  ? {}
                  : {
                      destroyedObjects: [
                        ...new Set([
                          ...(res.thisWay?.destroyedObjects ?? []),
                          ...(out.thisWay.destroyedObjects ?? []),
                        ]),
                      ],
                    }),
                // Urge to Feed (CR 608.2c): the permanents tapped; left out until there are some.
                ...(res.thisWay?.tappedObjects === undefined &&
                out.thisWay.tappedObjects === undefined
                  ? {}
                  : {
                      tappedObjects: [
                        ...new Set([
                          ...(res.thisWay?.tappedObjects ?? []),
                          ...(out.thisWay.tappedObjects ?? []),
                        ]),
                      ],
                    }),
                // Akiri, Fearless Voyager (CR 608.2c): what attachments were taken off; left out until there are some.
                ...(res.thisWay?.unattachedFrom === undefined &&
                out.thisWay.unattachedFrom === undefined
                  ? {}
                  : {
                      unattachedFrom: [
                        ...new Set([
                          ...(res.thisWay?.unattachedFrom ?? []),
                          ...(out.thisWay.unattachedFrom ?? []),
                        ]),
                      ],
                    }),
                // Illusionist's Gambit (CR 608.2c): the creatures removed from combat; left out until there are some.
                ...(res.thisWay?.removedFromCombat === undefined &&
                out.thisWay.removedFromCombat === undefined
                  ? {}
                  : {
                      removedFromCombat: [
                        ...new Set([
                          ...(res.thisWay?.removedFromCombat ?? []),
                          ...(out.thisWay.removedFromCombat ?? []),
                        ]),
                      ],
                    }),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.discardedValue === undefined &&
                out.thisWay.discardedValue === undefined
                  ? {}
                  : {
                      discardedValue:
                        (res.thisWay?.discardedValue ?? 0) + (out.thisWay.discardedValue ?? 0),
                    }),
                searched: (res.thisWay?.searched ?? 0) + (out.thisWay.searched ?? 0),
                // Scythe Specter (CR 202.3): the greatest mana value discarded, in all and by each player; not a sum. Left out until a card is discarded.
                ...mergeGreatest(
                  res.thisWay?.discardedGreatest,
                  out.thisWay.discardedGreatest,
                  res.thisWay?.discardedGreatestBy,
                  out.thisWay.discardedGreatestBy,
                ),
                // Havoc Eater: the power of the creatures goaded; left out until some are.
                ...(res.thisWay?.goadedPower === undefined && out.thisWay.goadedPower === undefined
                  ? {}
                  : {
                      goadedPower: (res.thisWay?.goadedPower ?? 0) + (out.thisWay.goadedPower ?? 0),
                    }),
                // Kaima, the Fractured Calm: the creatures goaded; left out until some are.
                ...(res.thisWay?.goadedCount === undefined && out.thisWay.goadedCount === undefined
                  ? {}
                  : {
                      goadedCount: (res.thisWay?.goadedCount ?? 0) + (out.thisWay.goadedCount ?? 0),
                    }),
                // Alexander, Ship's Fool: the greatest mana value among cards revealed, not a sum; left out until a card is revealed.
                ...(res.thisWay?.revealedGreatest === undefined &&
                out.thisWay.revealedGreatest === undefined
                  ? {}
                  : {
                      revealedGreatest: Math.max(
                        res.thisWay?.revealedGreatest ?? 0,
                        out.thisWay.revealedGreatest ?? 0,
                      ),
                    }),
                // Disorienting Choice: the permanents a `controllersMayExile` named; left out until there are some.
                ...(res.thisWay?.chosenPermanents === undefined &&
                out.thisWay.chosenPermanents === undefined
                  ? {}
                  : {
                      chosenPermanents: [
                        ...new Set([
                          ...(res.thisWay?.chosenPermanents ?? []),
                          ...(out.thisWay.chosenPermanents ?? []),
                        ]),
                      ],
                    }),
                ...mergeTypes(res.thisWay?.discardedTypes, out.thisWay.discardedTypes),
                ...mergeDiscardedCounts(
                  res.thisWay?.discardedCountBy,
                  out.thisWay.discardedCountBy,
                ),
                ...mergeHandPut(res.thisWay?.handPutBy, out.thisWay.handPutBy),
                // Issue 279: the greatest number one player discarded, not a sum.
                discardedMost: Math.max(
                  res.thisWay?.discardedMost ?? 0,
                  out.thisWay.discardedMost ?? 0,
                ),
                damageDealt: (res.thisWay?.damageDealt ?? 0) + (out.thisWay.damageDealt ?? 0),
                ...(res.thisWay?.objectsDamaged === undefined &&
                out.thisWay.objectsDamaged === undefined
                  ? {}
                  : {
                      objectsDamaged:
                        (res.thisWay?.objectsDamaged ?? 0) + (out.thisWay.objectsDamaged ?? 0),
                    }),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.damagedObjectIds === undefined &&
                out.thisWay.damagedObjectIds === undefined
                  ? {}
                  : {
                      damagedObjectIds: [
                        ...new Set([
                          ...(res.thisWay?.damagedObjectIds ?? []),
                          ...(out.thisWay.damagedObjectIds ?? []),
                        ]),
                      ],
                    }),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.damagedPlayers === undefined &&
                out.thisWay.damagedPlayers === undefined
                  ? {}
                  : {
                      damagedPlayers: [
                        ...new Set([
                          ...(res.thisWay?.damagedPlayers ?? []),
                          ...(out.thisWay.damagedPlayers ?? []),
                        ]),
                      ],
                    }),
                // Left out until there is some, so the state of every game that never reads it is what it was.
                ...(res.thisWay?.excessDamageDealt === undefined &&
                out.thisWay.excessDamageDealt === undefined
                  ? {}
                  : {
                      excessDamageDealt:
                        (res.thisWay?.excessDamageDealt ?? 0) +
                        (out.thisWay.excessDamageDealt ?? 0),
                    }),
                countersRemoved:
                  (res.thisWay?.countersRemoved ?? 0) + (out.thisWay.countersRemoved ?? 0),
                ...mergePowerBy(res.thisWay?.exiledPowerBy, out.thisWay.exiledPowerBy),
                ...mergeExiledCreaturesBy(
                  res.thisWay?.exiledCreaturesBy,
                  out.thisWay.exiledCreaturesBy,
                ),
                ...mergeCreaturesBy(
                  res.thisWay?.destroyedCreaturesBy,
                  out.thisWay.destroyedCreaturesBy,
                ),
                ...mergeLandsBy(res.thisWay?.destroyedLandsBy, out.thisWay.destroyedLandsBy),
                ...mergeSacrificedLandsBy(
                  res.thisWay?.sacrificedLandsBy,
                  out.thisWay.sacrificedLandsBy,
                ),
                discardedBy: [
                  ...new Set([
                    ...(res.thisWay?.discardedBy ?? []),
                    ...(out.thisWay.discardedBy ?? []),
                  ]),
                ],
                discardedHandBy: [
                  ...new Set([
                    ...(res.thisWay?.discardedHandBy ?? []),
                    ...(out.thisWay.discardedHandBy ?? []),
                  ]),
                ],
                couldntSacrifice: [
                  ...new Set([
                    ...(res.thisWay?.couldntSacrifice ?? []),
                    ...(out.thisWay.couldntSacrifice ?? []),
                  ]),
                ],
                // Entropic Battlecruiser (CR 609.3): the players asked to discard who discarded nothing; left out until there is one.
                ...seatsOf(
                  'couldntDiscard',
                  mergeSeats(res.thisWay?.couldntDiscard, out.thisWay.couldntDiscard),
                ),
                // Creeping Dread (CR 205.2a): the card types each player discarded; left out until a card is discarded.
                ...mergeTypesBy(res.thisWay?.discardedTypesBy, out.thisWay.discardedTypesBy),
                // Left out until there is some, so the state of every game that never reads them is what it was.
                ...seatsOf(
                  'sacrificedBy',
                  mergeSeats(res.thisWay?.sacrificedBy, out.thisWay.sacrificedBy),
                ),
                ...seatsOf('drewBy', mergeSeats(res.thisWay?.drewBy, out.thisWay.drewBy)),
                ...seatsOf('putBy', mergeSeats(res.thisWay?.putBy, out.thisWay.putBy)),
                ...seatsOf(
                  'acceptedBy',
                  mergeSeats(res.thisWay?.acceptedBy, out.thisWay.acceptedBy),
                ),
                ...(res.thisWay?.playersPut === undefined && out.thisWay.playersPut === undefined
                  ? {}
                  : {
                      playersPut: (res.thisWay?.playersPut ?? 0) + (out.thisWay.playersPut ?? 0),
                    }),
                ...seatsOf(
                  'searchedBy',
                  mergeSeats(res.thisWay?.searchedBy, out.thisWay.searchedBy),
                ),
                ...(res.thisWay?.cardsRevealed === undefined &&
                out.thisWay.cardsRevealed === undefined
                  ? {}
                  : {
                      cardsRevealed:
                        (res.thisWay?.cardsRevealed ?? 0) + (out.thisWay.cardsRevealed ?? 0),
                    }),
                ...(res.thisWay?.cardsDrawn === undefined && out.thisWay.cardsDrawn === undefined
                  ? {}
                  : { cardsDrawn: (res.thisWay?.cardsDrawn ?? 0) + (out.thisWay.cardsDrawn ?? 0) }),
                ...(res.thisWay?.playersAccepted === undefined &&
                out.thisWay.playersAccepted === undefined
                  ? {}
                  : {
                      playersAccepted:
                        (res.thisWay?.playersAccepted ?? 0) + (out.thisWay.playersAccepted ?? 0),
                    }),
              },
            }),
        // D-271: the die the instruction rolled, which "if the result is 1" of a later instruction reads (a later roll replaces it).
        ...(out.chosenNumber === undefined ? {} : { chosenNumber: out.chosenNumber }),
        ...(out.dieResult === undefined ? {} : { dieResult: out.dieResult }),
        ...(out.diceResults === undefined ? {} : { diceResults: out.diceResults }),
        ...(out.otherDieResult === undefined ? {} : { otherDieResult: out.otherDieResult }),
        ...(out.clashWon === undefined ? {} : { clashWon: out.clashWon }),
        ...(out.clashOpponent === undefined ? {} : { clashOpponent: out.clashOpponent }),
        ...(out.coinFlipWon === undefined ? {} : { coinFlipWon: out.coinFlipWon }),
        ...(out.repeatEffect === undefined ? {} : { repeatEffect: out.repeatEffect }),
        ...(out.coinTally === undefined ? {} : { coinTally: out.coinTally }),
        // D-135: what the instruction did, for "if you do" and "when you do"; a `may` effect starts it again.
        ...(out.resetPerformed === true
          ? { performed: 0 }
          : out.performed === undefined
            ? {}
            : { performed: (res.performed ?? 0) + out.performed }),
        // An answer to "pay to enter untapped" or "choose a creature type" belongs to the one move that
        // asked for it.
        ...((head.kind === 'move' || head.kind === 'enterToken') && res.entersPaid != null
          ? { entersPaid: null }
          : {}),
        ...(head.kind === 'move' && res.entersChosen != null ? { entersChosen: null } : {}),
        ...(head.kind === 'chooseObjects' && head.chosen !== null
          ? {
              chosenObjects: {
                ...res.chosenObjects,
                // CR 701.38a (`perVote`): the choices of every vote are one set, a permanent chosen for several votes once.
                [head.id]:
                  (head.asVoter === undefined || head.asVoter.first) &&
                  (head.joined === undefined || head.joined.first) &&
                  (head.ofPlayer === undefined || head.ofPlayer.first)
                    ? head.chosen
                    : [...new Set([...(res.chosenObjects?.[head.id] ?? []), ...head.chosen])],
              },
            }
          : {}),
        // The Black Gate: the player chosen is what "that player" means for the rest of the resolution.
        // A secret choice (Stalking Leonin) is not "that player": it stays on the permanent.
        ...(head.kind === 'choosePlayer' && head.chosen !== null && head.secret !== true
          ? { chosenPlayer: head.chosen }
          : {}),
        // CR 608.2d (Stinging Study): the commander mana value the controller chose is what the amount `chosenValue` reads from here on.
        ...(head.kind === 'chooseCommanderValue' && head.chosen !== null
          ? { chosenValue: head.chosen }
          : {}),
        // CR 122.1, 608.2d: the kind of counter chosen (or picked at random) is what `addCounters` with `counterKind` `chosen` puts, for the rest of the resolution.
        ...(head.kind === 'chooseCounterKind' && head.chosen !== null
          ? { chosenCounterKind: head.chosen }
          : {}),
        // CR 608.2d, 801.5b: the opponent the controller chose is what the effect queued right after reads as it starts.
        ...(head.kind === 'chooseOpponent' && head.chosen !== null
          ? { chosenOpponent: head.chosen }
          : {}),
      },
    };
    // D-191: the answers to the replacement questions of the damage belong to the one instruction that asked them.
    if (state.resolution?.damageAnswers !== undefined) {
      const { damageAnswers: _answered, ...rest } = state.resolution;
      state = { ...state, resolution: rest };
    }
    if (
      (head.kind === 'move' || head.kind === 'enterToken') &&
      (state.resolution?.entersCopy !== undefined ||
        state.resolution?.entersCopyOther !== undefined ||
        state.resolution?.entersAuraHost !== undefined)
    ) {
      const {
        entersCopy: _answered,
        entersCopyOther: _other,
        entersAuraHost: _host,
        ...rest
      } = state.resolution;
      state = { ...state, resolution: rest };
    }
    // The opponent chosen belongs to the one effect that asked for it (rules/choose-opponent.ts): once that effect has started, the next one asks again.
    if (
      head.kind === 'effect' &&
      asksWhichOpponent(head.effect) &&
      state.resolution?.chosenOpponent !== undefined
    ) {
      const { chosenOpponent: _used, ...rest } = state.resolution;
      state = { ...state, resolution: rest };
    }
    // CR 310.9a: and the protector chosen for a battle that entered.
    if (head.kind === 'move' && state.resolution?.entersProtector !== undefined) {
      const { entersProtector: _protector, ...rest } = state.resolution;
      state = { ...state, resolution: rest };
    }
    // D-225: so does the card revealed for a land's "you may reveal a card".
    if (
      (head.kind === 'move' || head.kind === 'enterToken') &&
      state.resolution?.entersRevealed !== undefined
    ) {
      const { entersRevealed: _revealed, ...rest } = state.resolution;
      state = { ...state, resolution: rest };
    }
    // D-185: the answers of devour and riot belong to the one move that asked for them, too.
    if (
      head.kind === 'move' &&
      (state.resolution?.entersDevour !== undefined ||
        state.resolution?.entersRiot !== undefined ||
        state.resolution?.entersRemoved !== undefined ||
        state.resolution?.entersExiled !== undefined ||
        state.resolution?.entersDiscarded !== undefined)
    ) {
      const {
        entersDevour: _devoured,
        entersRiot: _riot,
        entersRemoved: _removed,
        entersExiled: _exiled,
        entersDiscarded: _discarded,
        ...rest
      } = state.resolution;
      state = { ...state, resolution: rest };
    }
    // CR 800.4g: the player chosen to make the choice of a player who left makes that one choice (rules/stand-in.ts).
    if (
      state.resolution !== null &&
      (head.kind === 'chooseStandIn' || state.resolution.standIn !== undefined)
    ) {
      state = { ...state, resolution: afterInstruction(state.resolution, head) };
    }
    // CR 406.1, 603.2c: a permanent a spell or ability exiled from the battlefield is exiled by the controller of that spell or ability (what "a spell or ability you control exiles" reads).
    events.push(
      ...out.events.map((e) =>
        e.kind === 'zoneChanged' &&
        e.fromZone === 'battlefield' &&
        e.toZone === 'exile' &&
        e.component !== true
          ? { ...e, causedBy: res.controller }
          : e,
      ),
    );
  }
  throw new Error('Resolution did not finish');
}

/** The object or player an Aura spell targeted, as it was still legal when the spell resolved (CR 608.2b). */
/** The card types of two `thisWay` tallies of discarded cards, each type once (CR 205.2a: a type counts once however many cards have it). */
/** The objects counters were put on, by kind of counter: each kind's objects joined, each once. */
function mergePutOn(
  a: Readonly<Record<string, readonly ObjectId[]>> | undefined,
  b: Readonly<Record<string, readonly ObjectId[]>> | undefined,
): Readonly<Record<string, readonly ObjectId[]>> {
  const out: Record<string, readonly ObjectId[]> = { ...a };
  for (const [kind, ids] of Object.entries(b ?? {})) {
    out[kind] = [...new Set([...(out[kind] ?? []), ...ids])];
  }
  return out;
}

/** The players of two `thisWay` tallies (who drew, who searched), each once, in the order they did it; undefined when neither has any. */
function mergeSeats(
  a: readonly SeatId[] | undefined,
  b: readonly SeatId[] | undefined,
): readonly SeatId[] | undefined {
  if (a === undefined && b === undefined) return undefined;
  return [...new Set([...(a ?? []), ...(b ?? [])])];
}

function seatsOf(
  key: 'drewBy' | 'searchedBy' | 'sacrificedBy' | 'putBy' | 'couldntDiscard' | 'acceptedBy',
  seats: readonly SeatId[] | undefined,
): {
  readonly couldntDiscard?: readonly SeatId[];
  readonly acceptedBy?: readonly SeatId[];
  readonly drewBy?: readonly SeatId[];
  readonly searchedBy?: readonly SeatId[];
  readonly sacrificedBy?: readonly SeatId[];
  readonly putBy?: readonly SeatId[];
} {
  return seats === undefined ? {} : { [key]: seats };
}

function mergeTypes(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): { readonly discardedTypes?: readonly string[]; readonly discardedTypeCount?: number } {
  if (a === undefined && b === undefined) return {};
  const types = [...new Set([...(a ?? []), ...(b ?? [])])];
  return { discardedTypes: types, discardedTypeCount: types.length };
}

/** The card types each player discarded, of two `thisWay` tallies, joined by seat (Creeping Dread); nothing when neither has any. */
function mergeTypesBy(
  a: Readonly<Record<number, readonly string[]>> | undefined,
  b: Readonly<Record<number, readonly string[]>> | undefined,
): { readonly discardedTypesBy?: Readonly<Record<number, readonly string[]>> } {
  if (a === undefined && b === undefined) return {};
  const by: Record<number, readonly string[]> = { ...a };
  for (const [seat, types] of Object.entries(b ?? {})) {
    by[Number(seat)] = [...new Set([...(by[Number(seat)] ?? []), ...types])];
  }
  return { discardedTypesBy: by };
}

/** The greatest mana value discarded, of two `thisWay` tallies: the larger one, and the larger of each player's (Scythe Specter); nothing when neither has any. */
function mergeGreatest(
  a: number | undefined,
  b: number | undefined,
  aBy: Readonly<Record<number, number>> | undefined,
  bBy: Readonly<Record<number, number>> | undefined,
): {
  readonly discardedGreatest?: number;
  readonly discardedGreatestBy?: Readonly<Record<number, number>>;
} {
  if (a === undefined && b === undefined) return {};
  const by: Record<number, number> = { ...aBy };
  for (const [seat, value] of Object.entries(bBy ?? {})) {
    by[Number(seat)] = Math.max(by[Number(seat)] ?? 0, value);
  }
  return { discardedGreatest: Math.max(a ?? 0, b ?? 0), discardedGreatestBy: by };
}

/** The cards of their hand each player put into their library, of two `thisWay` tallies, added by seat (Winds of Change); nothing when neither has any. */
function mergeHandPut(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly handPutBy?: Readonly<Record<number, number>> } {
  if (a === undefined && b === undefined) return {};
  const total: Record<number, number> = { ...a };
  for (const [seat, n] of Object.entries(b ?? {})) {
    total[Number(seat)] = (total[Number(seat)] ?? 0) + n;
  }
  return { handPutBy: total };
}

/** The cards each player discarded, of two `thisWay` tallies, added by seat (Dark Deal); nothing when neither has any. */
function mergeDiscardedCounts(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly discardedCountBy?: Readonly<Record<number, number>> } {
  if (a === undefined && b === undefined) return {};
  const total: Record<number, number> = { ...a };
  for (const [seat, n] of Object.entries(b ?? {})) {
    total[Number(seat)] = (total[Number(seat)] ?? 0) + n;
  }
  return { discardedCountBy: total };
}

/** The totals of power by seat of two `thisWay` tallies, added (Oversimplify); nothing when neither has any. */
function mergePowerBy(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly exiledPowerBy?: Readonly<Record<number, number>> } {
  if (a === undefined && b === undefined) return {};
  const total: Record<number, number> = { ...a };
  for (const [seat, power] of Object.entries(b ?? {})) {
    total[Number(seat)] = (total[Number(seat)] ?? 0) + power;
  }
  return { exiledPowerBy: total };
}

/** The exiled creatures by seat of two `thisWay` tallies, added (Winds of Abandon); nothing when neither has any. */
function mergeExiledCreaturesBy(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly exiledCreaturesBy?: Readonly<Record<number, number>> } {
  const merged = mergeCreaturesBy(a, b).destroyedCreaturesBy;
  return merged === undefined ? {} : { exiledCreaturesBy: merged };
}

/** The lands by seat of two `thisWay` tallies, added (From the Ashes); nothing when neither has any. */
function mergeLandsBy(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly destroyedLandsBy?: Readonly<Record<number, number>> } {
  const merged = mergeCreaturesBy(a, b).destroyedCreaturesBy;
  return merged === undefined ? {} : { destroyedLandsBy: merged };
}

/** The lands sacrificed by seat of two `thisWay` tallies, added; nothing when neither has any. */
function mergeSacrificedLandsBy(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly sacrificedLandsBy?: Readonly<Record<number, number>> } {
  const merged = mergeCreaturesBy(a, b).destroyedCreaturesBy;
  return merged === undefined ? {} : { sacrificedLandsBy: merged };
}

/** The creatures by seat of two `thisWay` tallies, added (Deadly Tempest); nothing when neither has any. */
function mergeCreaturesBy(
  a: Readonly<Record<number, number>> | undefined,
  b: Readonly<Record<number, number>> | undefined,
): { readonly destroyedCreaturesBy?: Readonly<Record<number, number>> } {
  if (a === undefined && b === undefined) return {};
  const total: Record<number, number> = { ...a };
  for (const [seat, count] of Object.entries(b ?? {})) {
    total[Number(seat)] = (total[Number(seat)] ?? 0) + count;
  }
  return { destroyedCreaturesBy: total };
}

function enchantedHost(
  res: ResolutionContext,
): { readonly object: ObjectId } | { readonly seat: SeatId } | null {
  for (const t of res.legalTargets) {
    if (t.specId !== ENCHANT_TARGET_ID) continue;
    if (t.kind === 'object') return { object: t.id };
    return { seat: t.seat };
  }
  return null;
}

/**
 * CR 400.7j, 608.2c (Timothar, Baron of Bats): the cards an instruction just put into exile, when `lastMoved` now holds some, become `exiledThisResolution`, which stays while the
 * later effects replace `lastMoved` (the Bat token an effect creates next). An instruction that moved nothing into exile leaves what was recorded.
 */
function exiledBy(out: StepOutcome): { readonly exiledThisResolution?: readonly ObjectId[] } {
  const exiled = (out.lastMoved ?? []).filter((id) => out.state.objects[id]?.zone === 'exile');
  return exiled.length === 0 ? {} : { exiledThisResolution: exiled };
}

/** The last part of a resolution (CR 608.2n, 608.3). `noteSoFar` notes the triggers of the events not yet checked (`continueResolution`). */
function finish(
  state: GameState,
  events: GameEvent[],
  noteSoFar: (at: GameState) => GameState,
): ResolveOutcome {
  const res = state.resolution;
  if (!res) return { state: noteSoFar(state), events, paused: false };
  let next: GameState = { ...state, resolution: null };
  const obj = next.objects[res.object];
  // The spell may already have left the stack (for example it countered itself away).
  if (obj && obj.zone === 'stack') {
    const types = derive(next, obj).types;
    const permanent = types.some((t) => isPermanentType(t));
    // CR 702.140c, 730.2 (Mutate): a mutating creature spell whose target is legal does not enter the battlefield: it merges with the creature, over or under as its controller
    // chooses. With the target illegal (CR 702.140b, or a creature that can not be merged with, `mergeRefusal`) it goes on as the creature spell it is.
    const mutateTarget = obj.stack?.alt === 'mutate' ? mutateTargetOf(res.legalTargets) : null;
    const mutateOn = mutateTarget === null ? undefined : next.objects[mutateTarget];
    if (
      mutateOn !== undefined &&
      obj.stack?.ability == null &&
      mergeRefusal(next, obj, mutateOn) === null
    ) {
      if (res.mutateOver === undefined) {
        return {
          state: setPending(noteSoFar(state), mutatePositionDecision(next, obj)),
          events,
          paused: true,
        };
      }
      const merged = mergeOnto(next, res.object, mutateOn.id, res.mutateOver);
      events.push(...merged.events);
      return { state: noteSoFar(merged.state), events, paused: false };
    }
    // CR 608.3c: an Aura spell enters attached to the object it targeted (it fizzled before this
    // if that target was illegal, CR 608.3b). The spell's own text says what it targeted.
    const auraHost =
      // CR 708.4: a face-down spell is no Aura spell (a card with morph that is an Aura).
      (auraTargetSpec(faceOf(next, obj)) === null && obj.stack?.alt !== 'bestow') || isFaceDown(obj)
        ? null
        : enchantedHost(res);
    // CR 715.3d: a spell cast as an Adventure that resolves is exiled instead of going to the
    // graveyard; a countered or fizzled one never gets here (CR 715.4) and goes to the graveyard.
    const adventure = isAdventureSpell(next, obj);
    // CR 614.1a, 608.2n (D-439): "exile that card instead of putting it into your graveyard as it resolves": an instant or sorcery that carries the mark is exiled.
    const exiled = exiledAsItResolves(obj, permanent, adventure);
    // CR 608.2n, 122.1 (D-651): "Exile this spell with three time counters on it": the instruction decides where the card goes: exile, with the counters.
    const timeCounters =
      obj.stack?.exileWithTimeCounters !== undefined && obj.card !== null && !permanent
        ? obj.stack.exileWithTimeCounters
        : null;
    // CR 702.27a (Galadriel group 3): "If the buyback cost was paid, put this spell into its owner's hand instead of into that player's graveyard as it resolves": an instant
    // or sorcery card; not a permanent, an Adventure, a flashback spell or one another effect sends to exile (those keep their own place).
    const boughtBack =
      (obj.stack?.boughtBack === true || obj.stack?.returnsToHand === true) &&
      obj.card !== null &&
      !permanent &&
      !adventure &&
      !exiled &&
      timeCounters === null &&
      obj.stack.flashback !== true &&
      obj.stack.jumpStart !== true &&
      obj.stack.aftermath !== true &&
      obj.stack.alt !== 'harmonize' &&
      obj.stack.exileInstead !== true;
    // Omen: "Then shuffle this card into its owner's library" instead of the graveyard, for a spell that resolves (a countered one goes to the graveyard) and that no
    // other effect sends to exile or the hand.
    const omen =
      isOmenSpell(next, obj) &&
      !exiled &&
      !boughtBack &&
      obj.stack?.flashback !== true &&
      obj.stack?.jumpStart !== true &&
      obj.stack?.exileInstead !== true;
    // CR 702.88a (Rebound): a spell cast from its caster's hand is exiled instead of going to the graveyard; one that a buyback, an Adventure, an exile effect or time counters already
    // place keeps that place.
    const rebound = rebounds(faceOf(next, obj), obj, controllerOf(next, obj), {
      permanent,
      elsewhere: adventure || exiled || timeCounters !== null || boughtBack || omen,
    });
    // Paradigm: "Then exile this spell" instead of the graveyard, for a card that resolves and that no other effect or keyword sends elsewhere.
    const paradigm = paradigms(faceOf(next, obj), obj, {
      permanent,
      elsewhere: adventure || exiled || timeCounters !== null || boughtBack || omen || rebound,
    });
    // CR 702.99 (Cipher): after its other effects, the controller of the spell may choose a creature they control to encode the card on; the card is then exiled instead of
    // going to the graveyard. Asked once, with a creature to choose; a spell that another effect or keyword already places keeps that place.
    const cipherable = ciphers(faceOf(next, obj), obj, {
      permanent,
      elsewhere:
        adventure || exiled || timeCounters !== null || boughtBack || omen || rebound || paradigm,
    });
    if (cipherable && res.cipherOn === undefined) {
      const legal = cipherCandidates(next, obj);
      if (legal.length > 0) {
        return {
          state: setPending(noteSoFar(state), {
            kind: 'choosePermanent',
            seat: controllerOf(state, obj),
            source: res.object,
            subject: res.object,
            purpose: 'cipher',
            min: 0,
            max: 1,
            legal,
          }),
          events,
          paused: true,
        };
      }
    }
    const encodedOn = cipherable && res.cipherOn != null ? res.cipherOn : null;
    const downBy = faceDownBy(obj);
    const moved = moveObject(next, {
      object: res.object,
      to: permanent
        ? 'battlefield'
        : adventure || exiled || timeCounters !== null || rebound || paradigm || encodedOn !== null
          ? 'exile'
          : boughtBack
            ? 'hand'
            : omen
              ? 'library'
              : 'graveyard',
      // CR 400.3 (D-353): an instant or sorcery that resolves goes to its OWNER's graveyard, whoever cast it (a card cast from another player's graveyard); a
      // permanent enters under its controller's control (CR 110.2), and an Adventure is exiled for its caster (CR 715.3d).
      toSeat: permanent || adventure ? controllerOf(state, obj) : obj.owner,
      // CR 110.2b, 608.3a: the permanent a spell another player gained control of becomes is theirs, and its controller by default is the player who put the spell on the stack.
      ...(permanent && obj.stack?.gainedControl !== undefined
        ? { controlFrom: obj.stack.gainedControl }
        : {}),
      entersPaid: res.entersPaid ?? null,
      entersChosen: res.entersChosen ?? null,
      ...(res.entersCopy === undefined ? {} : { entersCopy: res.entersCopy }),
      ...(res.entersCopyOther === undefined ? {} : { entersCopyOther: res.entersCopyOther }),
      ...(res.entersAuraHost === undefined ? {} : { entersAuraHost: res.entersAuraHost }),
      ...(res.entersProtector === undefined ? {} : { entersProtector: res.entersProtector }),
      ...(res.entersDevour === undefined ? {} : { entersDevour: res.entersDevour }),
      ...(res.entersRemoved === undefined ? {} : { entersRemoved: res.entersRemoved }),
      ...(res.entersExiled === undefined ? {} : { entersExiled: res.entersExiled }),
      ...(res.entersDiscarded === undefined ? {} : { entersDiscarded: res.entersDiscarded }),
      ...(res.entersRiot === undefined ? {} : { entersRiot: res.entersRiot }),
      ...(res.entersRevealed === undefined ? {} : { entersRevealed: res.entersRevealed }),
      ...(adventure && timeCounters === null ? { onAdventure: true as const } : {}),
      // CR 702.37c, 708.4: "When the spell resolves, it enters the battlefield with the same characteristics the spell had": a face-down spell becomes a face-down permanent.
      ...(permanent && downBy !== null ? { entersFaceDown: downBy } : {}),
      // CR 702.190b: a permanent spell whose sneak cost was paid enters tapped (and attacking, below).
      ...(permanent && obj.stack?.alt === 'sneak' ? { tapped: true } : {}),
    });
    if (moved.kind === 'done') {
      next = moved.state;
      events.push(...moved.events);
      // CR 122.1, 702.62b (D-651): the time counters go on the card as it is exiled (a card with suspend and a time counter in exile is suspended).
      if (timeCounters !== null && moved.newObject !== null) {
        const counter = obj.stack?.exileCounter ?? TIME_COUNTER;
        next = patchObject(next, moved.newObject, { counters: { [counter]: timeCounters } });
        events.push({
          kind: 'counterAdded',
          object: moved.newObject,
          counter,
          count: timeCounters,
        });
      }
      if (omen) {
        // The spell shuffles its owner's library: its controller caused it (CR 112.2).
        const shuffled = shuffleLibrary(next, obj.owner, [], controllerOf(next, obj));
        next = shuffled.state;
        events.push(...shuffled.events);
      }
      if (auraHost !== null && moved.newObject !== null) {
        const attached =
          'seat' in auraHost
            ? attachEnteredToPlayer(next, moved.newObject, auraHost.seat)
            : attachEntered(next, moved.newObject, auraHost.object);
        next = attached.state;
        events.push(...attached.events);
      }
      // CR 702.109a, 603.7 (D-121): a dash spell creates, as it resolves, the delayed triggered ability that
      // returns the permanent it became at the beginning of the next end step. It belongs to the spell's
      // controller (CR 603.7d) and names that permanent (CR 603.7c).
      if (obj.stack?.alt === 'dash' && moved.newObject !== null) {
        next = {
          ...next,
          delayedTriggers: [
            ...next.delayedTriggers,
            {
              source: moved.newObject,
              controller: controllerOf(state, obj),
              ability: DASH_RETURN_ABILITY,
            },
          ],
        };
      }
      // CR 702.185a, 603.7: a warp spell creates, as it resolves, the delayed triggered ability that exiles the permanent it became at the beginning of the next end step.
      if (obj.stack?.alt === 'warp' && moved.newObject !== null) {
        next = {
          ...next,
          delayedTriggers: [
            ...next.delayedTriggers,
            {
              source: moved.newObject,
              controller: controllerOf(state, obj),
              ability: WARP_EXILE_ABILITY,
            },
          ],
        };
      }
      // CR 702.190b, 508.4: a permanent spell whose sneak cost was paid enters attacking what the returned creature attacked.
      if (permanent && obj.stack?.alt === 'sneak' && moved.newObject !== null) {
        next = enterAttackingLikeReturned(next, moved.newObject, obj.stack.returnedAttack);
      }
      // CR 702.152a, 603.7: a blitz spell creates, as it resolves, the delayed triggered ability that sacrifices the permanent it became at the beginning of the next end step.
      if (obj.stack?.alt === 'blitz' && moved.newObject !== null) {
        next = {
          ...next,
          delayedTriggers: [
            ...next.delayedTriggers,
            {
              source: moved.newObject,
              controller: controllerOf(state, obj),
              ability: BLITZ_SACRIFICE_ABILITY,
            },
          ],
        };
      }
      // CR 307.1, 603.7 (Necromancy): a spell cast when a sorcery could not have been creates, as it resolves, the delayed triggered ability that has the controller of the permanent it
      // became sacrifice it at the beginning of the next cleanup step.
      if (obj.stack?.sacrificeAtCleanup === true && moved.newObject !== null && permanent) {
        next = {
          ...next,
          delayedTriggers: [
            ...next.delayedTriggers,
            {
              source: moved.newObject,
              controller: controllerOf(state, obj),
              ability: FLASH_SACRIFICE_ABILITY,
            },
          ],
        };
      }
      // Issue 121 (Forger's Foundry, CR 607.2a): "exiled with this artifact": the permanent that gave the replacement remembers the card.
      const mark = obj.stack?.exileOnResolve;
      if (exiled && moved.newObject !== null && mark?.linked === true) {
        const owner = next.objects[mark.source];
        if (owner?.zone === 'battlefield') {
          next = patchObject(next, owner.id, {
            linkedExile: [...(owner.linkedExile ?? []), moved.newObject],
          });
        }
      }
      // CR 702.88a, 603.7, 603.7c: the card a rebounding spell became in exile is cast at the beginning of its caster's next upkeep (if they choose and it is still there).
      if (rebound && moved.newObject !== null) {
        next = {
          ...next,
          delayedTriggers: [
            ...next.delayedTriggers,
            reboundTrigger(moved.newObject, controllerOf(state, obj)),
          ],
        };
      }
      // Paradigm, CR 603.7, 603.7d: the first time a spell with the keyword resolves for its controller (a card or a copy of it), they get the delayed ability of its card.
      const paradigmOf = permanent ? null : paradigmCard(faceOf(state, obj), obj);
      if (paradigmOf !== null) {
        const made = paradigmTrigger(
          next,
          paradigmOf,
          moved.newObject ?? res.object,
          controllerOf(state, obj),
        );
        if (made !== null) next = { ...next, delayedTriggers: [...next.delayedTriggers, made] };
      }
      // CR 702.99 (Cipher): the card exiled as it resolved is encoded on the creature, which has the ability to copy it and cast the copy for as long as it stays on the battlefield.
      if (
        encodedOn !== null &&
        moved.newObject !== null &&
        next.objects[encodedOn]?.zone === 'battlefield'
      ) {
        next = encodeOn(next, moved.newObject, encodedOn);
      }
      // CR 603.7, 603.7c (D-439): the card exiled as it resolved comes back to its owner's hand at the beginning of the next end step.
      if (exiled && moved.newObject !== null) {
        const back = returnExiledSpell(obj, moved.newObject);
        if (back !== null) {
          next = { ...next, delayedTriggers: [...next.delayedTriggers, back] };
        }
      }
      events.push({ kind: 'resolved', object: res.object });
      // CR 714.2d (Narci, Fable Singer): a chapter ability that finished resolving, and whether it is the final one of the Saga it belongs to (a Saga that has left the
      // battlefield is no Saga a player controls, so nothing is said of it).
      const chapter = obj.stack?.kind === 'ability' ? obj.stack.chapter : undefined;
      const source = obj.stack?.source;
      const saga = source == null ? undefined : next.objects[source];
      if (chapter !== undefined && saga?.zone === 'battlefield') {
        events.push({
          kind: 'chapterAbilityResolved',
          object: saga.id,
          chapter,
          final: finalChapterOf(derive(next, saga).abilities) === chapter,
        });
      }
    } else if (
      moved.decision.kind === 'confirmOptional' ||
      moved.decision.kind === 'chooseOption' ||
      moved.decision.kind === 'choosePermanent' ||
      moved.decision.kind === 'chooseCards'
    ) {
      // CR 614.12, 614.12a: the permanent asks as it enters; the resolution waits (still in `state`)
      // and finishes the move when the answer arrives.
      return {
        state: setPending(noteSoFar(state), moved.decision),
        events,
        paused: true,
      };
    }
  }
  return { state: noteSoFar(next), events, paused: false };
}

/**
 * Records the answer to a choosePermanent decision on the instruction that asked (CR 608.2d), then
 * continues. The caller has checked the answer against the decision.
 */
export function answerResolutionChoice(
  state: GameState,
  chosen: readonly ObjectId[],
  players: readonly SeatId[] = [],
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head === undefined) return null;
  // Ward—Blight 2 (CR 701.68a): the payer chose the creature that gets the -1/-1 counters of the cost they accepted (rules/pay-unless.ts).
  if (
    (head.kind === 'counterUnlessPays' || head.kind === 'unlessPays') &&
    head.stage === 'blight'
  ) {
    const d = state.pending;
    if (d?.kind !== 'choosePermanent') return null;
    const answer = blightUnless(state, res, head, d.seat, chosen);
    return answer === null ? null : continueUnless(answer, res);
  }
  // Ward—Sacrifice a legendary creature (CR 701.21a): the payer chose the permanents they sacrifice for the cost they accepted (rules/pay-unless.ts).
  if (
    (head.kind === 'counterUnlessPays' || head.kind === 'unlessPays') &&
    head.stage === 'sacrifice'
  ) {
    const d = state.pending;
    if (d?.kind !== 'choosePermanent') return null;
    const answer = sacrificeUnless(state, res, head, d.seat, chosen);
    return answer === null ? null : continueUnless(answer, res);
  }
  // CR 701.67a (Ward—Waterbend): the permanents tapped for the cost the payer accepted (rules/pay-unless.ts).
  if (
    (head.kind === 'counterUnlessPays' || head.kind === 'unlessPays') &&
    head.stage === 'waterbend'
  ) {
    const d = state.pending;
    if (d?.kind !== 'choosePermanent') return null;
    const answer = waterbendUnless(state, res, head, d.seat, chosen);
    return answer === null ? null : continueUnless(answer, res);
  }
  // D-668 (CR 303.4f): the permanent a token that is an Aura enters enchanting.
  if (
    head.kind === 'enterToken' &&
    state.pending?.kind === 'choosePermanent' &&
    state.pending.purpose === 'auraHost'
  ) {
    const [host] = chosen;
    if (host === undefined) return null;
    return continueResolution(
      {
        ...state,
        pending: null,
        resolution: { ...res, queue: [{ ...head, host }, ...res.queue.slice(1)] },
      },
      [],
    );
  }
  if (
    head.kind !== 'chooseSacrifice' &&
    head.kind !== 'chooseObjects' &&
    head.kind !== 'chooseMove' &&
    head.kind !== 'chooseTap' &&
    head.kind !== 'chooseAttach' &&
    head.kind !== 'turnUpAttach' &&
    head.kind !== 'turnUpCopy' &&
    head.kind !== 'chooseEach' &&
    head.kind !== 'fightPairs' &&
    head.kind !== 'proliferate' &&
    head.kind !== 'timeTravel' &&
    head.kind !== 'removeSuspendedTime' &&
    head.kind !== 'auraEntry' &&
    head.kind !== 'ringTempts' &&
    head.kind !== 'pair' &&
    head.kind !== 'empowerJace' &&
    head.kind !== 'amass' &&
    head.kind !== 'bolster' &&
    head.kind !== 'populate' &&
    head.kind !== 'copySpell' &&
    head.kind !== 'moveCounters' &&
    head.kind !== 'distributeCounters' &&
    head.kind !== 'blight' &&
    head.kind !== 'conniveNext' &&
    head.kind !== 'spare'
  ) {
    return null;
  }
  // CR 608.2d, 701.21a (Slaughter the Strong): the answer names the permanents kept; the rest of the ones the player controls that match are sacrificed (the ones that can't be, stay).
  const asked = state.pending;
  if (
    head.kind === 'chooseSacrifice' &&
    (head.keepPowerAtMost !== undefined ||
      head.keepCountAtMost !== undefined ||
      head.keepCountExactly !== undefined)
  ) {
    if (asked?.kind !== 'choosePermanent' || asked.purpose !== 'keep') return null;
    const sacrificed = asked.legal.filter(
      (id) => !chosen.includes(id) && !cantBeSacrificed(state, id),
    );
    return continueResolution(
      {
        ...state,
        pending: null,
        resolution: { ...res, queue: [{ ...head, chosen: sacrificed }, ...res.queue.slice(1)] },
      },
      [],
    );
  }
  // CR 701.34a (D-149): a proliferate also names the players chosen.
  const updated: Instruction =
    head.kind === 'proliferate' ? { ...head, chosen, players } : { ...head, chosen };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to a chooseParty decision (CR 700.8d) on the `chooseParty` instruction that asked, then continues. Null when no such question is pending. The caller has checked
 * the answer against the decision.
 */
export function answerResolutionParty(
  state: GameState,
  party: readonly { readonly type: PartyType; readonly object: ObjectId }[],
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'chooseParty') return null;
  return continueResolution(
    {
      ...state,
      pending: null,
      resolution: { ...res, queue: [{ ...head, chosen: party }, ...res.queue.slice(1)] },
    },
    [],
  );
}

/**
 * Records the answer to a chooseCards decision (CR 701.23, 701.9) on the search, discard or put-on-top
 * instruction that asked, then continues. The caller has checked the answer against the decision.
 */
export function answerResolutionCards(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  // Ward's discard (D-095): the payer chose the cards of the cost they accepted (rules/pay-unless.ts).
  if (
    res &&
    (head?.kind === 'counterUnlessPays' || head?.kind === 'unlessPays') &&
    head.stage === 'discard'
  ) {
    const d = state.pending;
    if (d?.kind !== 'chooseCards') return null;
    const answer = discardUnless(state, res, head, d.seat, chosen);
    return answer === null ? null : continueUnless(answer, res);
  }
  // Ulamog's Nullifier (CR 608.2d): the payer chose the cards of exile of the cost they accepted (rules/pay-unless.ts).
  if (
    res &&
    (head?.kind === 'counterUnlessPays' || head?.kind === 'unlessPays') &&
    head.stage === 'putExile'
  ) {
    const d = state.pending;
    if (d?.kind !== 'chooseCards') return null;
    const answer = putExileUnless(state, res, head, d.seat, chosen);
    return answer === null ? null : continueUnless(answer, res);
  }
  // Library of Leng: the cards of an effect's discard that go on top of the library, the first chosen on top.
  if (res && head?.kind === 'discard' && state.pending?.kind === 'chooseCards') {
    if (state.pending.purpose === 'discardToTop') {
      const updated: Instruction = { ...head, toTop: chosen };
      return continueResolution(
        {
          ...state,
          pending: null,
          resolution: { ...res, queue: [updated, ...res.queue.slice(1)] },
        },
        [],
      );
    }
  }
  if (
    !res ||
    head === undefined ||
    (head.kind !== 'search' &&
      head.kind !== 'discard' &&
      head.kind !== 'putOnTop' &&
      head.kind !== 'lookTake' &&
      head.kind !== 'lookSplit' &&
      head.kind !== 'pileSeparate' &&
      head.kind !== 'creaturePiles' &&
      head.kind !== 'permanentPiles' &&
      head.kind !== 'opponentChoosesCard' &&
      head.kind !== 'opponentsChoose' &&
      head.kind !== 'graveyardUpkeep' &&
      head.kind !== 'handCards' &&
      head.kind !== 'castFree' &&
      head.kind !== 'behold' &&
      head.kind !== 'splitExiled' &&
      head.kind !== 'graveyardPair' &&
      head.kind !== 'copyFromCards' &&
      head.kind !== 'chooseMove')
  ) {
    return null;
  }
  const updated: Instruction = { ...head, chosen };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records how many times the controller pays ("You may pay any amount of {R}", D-151) on the `payAmount` instruction that asked, then continues.
 * Null when no such question is pending.
 */
export function answerResolutionPayAmount(state: GameState, amount: number): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (
    !res ||
    (head?.kind !== 'payAmount' &&
      head?.kind !== 'payTogether' &&
      head?.kind !== 'drawUpTo' &&
      head?.kind !== 'chooseNumber' &&
      head?.kind !== 'secretNumbers')
  )
    return null;
  const updated: Instruction = { ...head, amount };
  const asked = state.pending;
  return continueResolution(
    {
      ...state,
      pending: null,
      resolution: {
        ...res,
        // CR 608.2d (Expel the Interlopers): the number chosen is kept for the instructions after it.
        ...(head.kind === 'chooseNumber' ? { chosenNumber: amount } : {}),
        queue: [updated, ...res.queue.slice(1)],
      },
    },
    // The choice of a number is public; a secret one says only that it was made (Wheel of Misfortune).
    head.kind === 'secretNumbers' && asked?.kind === 'chooseX'
      ? [
          {
            kind: 'secretlyChose',
            seat: asked.seat,
            object: res.source ?? asked.source,
            what: 'number',
          },
        ]
      : head.kind === 'chooseNumber' && asked?.kind === 'chooseX'
        ? [
            {
              kind: 'optionChosen',
              seat: asked.seat,
              source: asked.source,
              purpose: 'number',
              option: String(amount),
            },
          ]
        : [],
  );
}

/**
 * Records the answer to an arrangeCards decision (CR 701.22, 701.25) on the arrange instruction that
 * asked, then continues. The caller has checked that every card looked at is placed exactly once.
 */
export function answerResolutionArrange(
  state: GameState,
  top: readonly ObjectId[],
  other: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head === undefined || head.kind !== 'arrange') return null;
  const updated: Instruction = { ...head, arranged: { top, other } };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to a "you may" (CR 603.5). Declining ends the ability: nothing else happens.
 */
export function answerResolutionOptional(state: GameState, accept: boolean): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head === undefined) return null;
  if (head.kind === 'anyOpponentMay') {
    // Sin Prodder (CR 608.2d, 101.4): the opponent asked has answered; the instruction acts on the answer next.
    const seat = head.seats[0];
    const answered: Instruction = { ...head, answer: accept };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [answered, ...res.queue.slice(1)] } },
      seat === undefined
        ? []
        : [{ kind: 'optionalAnswered', seat, source: res.source, accepted: accept }],
    );
  }
  if (head.kind === 'playerMay' || head.kind === 'miracleReveal') {
    // D-210: the player asked has answered; the instruction runs the effect (or what is done otherwise) next. D-274: so does the
    // player who drew a card with miracle, who is not always the controller of the resolving spell (CR 702.94a); declining the reveal
    // leaves no event, because the events are public and one would tell the opponent that the card drawn has miracle.
    const answered: Instruction = { ...head, answer: accept };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [answered, ...res.queue.slice(1)] } },
      head.kind === 'miracleReveal'
        ? []
        : [{ kind: 'optionalAnswered', seat: head.seat, source: res.source, accepted: accept }],
    );
  }
  if (
    head.kind !== 'confirmOptional' &&
    head.kind !== 'mayEffect' &&
    head.kind !== 'graveyardPair' &&
    head.kind !== 'exileAnyNumber' &&
    head.kind !== 'exileTopOrTake'
  ) {
    return null;
  }
  const events: GameEvent[] = [
    { kind: 'optionalAnswered', seat: res.controller, source: res.source, accepted: accept },
  ];
  // The ability's own "you may" ends the ability when declined (CR 603.5); one inside an effect
  // (`mayEffect`, D-111) only drops that effect.
  // `exileTopOrTake`: declining goes on to the next card, so the instruction stays with its answer.
  const queue: readonly Instruction[] =
    accept || head.kind === 'exileTopOrTake'
      ? [{ ...head, answer: accept }, ...res.queue.slice(1)]
      : head.kind === 'mayEffect' || head.kind === 'graveyardPair' || head.kind === 'exileAnyNumber'
        ? res.queue.slice(1)
        : [];
  // CR 603.2h (D-256): accepting the ability's own "you may" takes the action of "Do this only once each turn".
  const answered =
    accept && head.kind === 'confirmOptional' ? recordActionTaken(state, res.object) : state;
  return continueResolution({ ...answered, pending: null, resolution: { ...res, queue } }, events);
}

/**
 * Records the answer to a "may search" (CR 608.2d, 701.23): the player who would search answered.
 * Accepting goes on to the search; declining ends it, with no put and no shuffle, and the rest of
 * the spell or ability goes on. Null when no such question is waiting.
 */
export function answerResolutionSearchMay(
  state: GameState,
  accept: boolean,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (!res || head?.kind !== 'search' || head.accepted !== null || d?.kind !== 'confirmOptional') {
    return null;
  }
  const events: GameEvent[] = [
    { kind: 'optionalAnswered', seat: d.seat, source: res.source, accepted: accept },
  ];
  // CR 701.23i, 101.4: in a group the "no" of a player is held with the others' answers, so the next player is asked.
  const queue: readonly Instruction[] = accept
    ? [{ ...head, accepted: true }, ...res.queue.slice(1)]
    : head.together !== undefined
      ? [{ ...head, accepted: false }, ...res.queue.slice(1)]
      : res.queue.slice(1);
  return continueResolution({ ...state, pending: null, resolution: { ...res, queue } }, events);
}

/**
 * Records the answer to "you may put that card onto the battlefield" of a search (CR 608.2d, 701.23; `search.mayPut`): the card found goes onto the battlefield when accepted and to the
 * hand when declined. Null when no such question is waiting.
 */
export function answerResolutionSearchPut(
  state: GameState,
  accept: boolean,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (!res || head?.kind !== 'search' || head.put !== null || d?.kind !== 'confirmOptional') {
    return null;
  }
  const events: GameEvent[] = [
    { kind: 'optionalAnswered', seat: d.seat, source: res.source, accepted: accept },
  ];
  const queue: readonly Instruction[] = [{ ...head, put: accept }, ...res.queue.slice(1)];
  return continueResolution({ ...state, pending: null, resolution: { ...res, queue } }, events);
}

/**
 * Records the answer to "you may pay ... or it enters tapped" (CR 614.12) for the permanent that
 * asked, which is the head of the queue when it is a move, or the spell resolving when the queue is
 * empty, then continues. Null when no such question is waiting.
 */
export function answerResolutionEntersPaid(state: GameState, paid: boolean): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  // D-208, D-211: the question of a land that reveals a card has no cost, only the words of the reveal.
  if (
    !res ||
    d?.kind !== 'confirmOptional' ||
    (d.cost === undefined && d.reveal === undefined && d.mayTapForRad === undefined)
  ) {
    return null;
  }
  const head = res.queue[0];
  // D-211: a token that is a copy of a land asks the same question; the object it names is the spell or ability that makes the token.
  const entering =
    head === undefined
      ? res.object
      : head.kind === 'move'
        ? head.object
        : head.kind === 'enterToken'
          ? res.object
          : null;
  if (entering !== d.source) return null;
  const events: GameEvent[] = [
    { kind: 'optionalAnswered', seat: d.seat, source: d.source, accepted: paid },
  ];
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersPaid: paid } },
    events,
  );
}

/**
 * Records the answer to "As this enters, choose a creature type / a color" (CR 614.12a, D-100) for the
 * permanent that asked: the head of the queue when it is a move or the token about to be created, or
 * the spell resolving when the queue is empty, then continues. Null when no such question is waiting.
 */
export function answerResolutionEntersChosen(
  state: GameState,
  option: string,
  chosen: ChosenValues,
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (
    !res ||
    d?.kind !== 'chooseOption' ||
    d.purpose === 'replacement' ||
    d.purpose === 'meldOrder' ||
    d.purpose === 'mutatePosition' ||
    d.purpose === 'resolvingValue' ||
    d.purpose === 'manaColor' ||
    d.purpose === 'counterPick' ||
    d.purpose === 'pile'
  )
    return null;
  const head = res.queue[0];
  // CR 614.12a (Guardian Archon): the opponent chosen secretly is not logged.
  const events: GameEvent[] =
    d.purpose === 'secretOpponent'
      ? []
      : [
          {
            kind: 'optionChosen',
            seat: d.seat,
            source: d.source,
            purpose: d.purpose,
            option,
          },
        ];
  // A token that is about to be created (nothing exists to point at): the instruction keeps the answer.
  if (
    head?.kind === 'enterToken' &&
    (head.chosen === null || d.purpose === 'eachPlayerOption') &&
    d.source === res.object
  ) {
    const updated: Instruction = { ...head, chosen };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      events,
    );
  }
  // A token that is a copy of a permanent that may enter as a copy asks about the spell or ability that creates it (D-225).
  const entering =
    head === undefined
      ? res.object
      : head.kind === 'move'
        ? head.object
        : head.kind === 'enterToken'
          ? res.object
          : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersChosen: chosen } },
    events,
  );
}

/**
 * Records the answer to an instance of riot (CR 702.136a, 702.136b, D-185) for the permanent that asked: on the token instruction at the head of the
 * queue (nothing exists yet to point at), or for the move at the head of it, or the spell resolving when the queue is empty, then continues. The
 * answers so far travel with the question (`riotSoFar`), so this one is added to them. Null when no such question is waiting.
 */
export function answerResolutionRiot(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'chooseOption' || (d.purpose !== 'riot' && d.purpose !== 'unleash'))
    return null;
  const head = res.queue[0];
  const events: GameEvent[] = [
    { kind: 'optionChosen', seat: d.seat, source: d.source, purpose: d.purpose, option },
  ];
  const answers = [...(d.riotSoFar ?? []), option];
  if (head?.kind === 'enterToken' && d.source === res.object) {
    const updated: Instruction = { ...head, riot: answers };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      events,
    );
  }
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersRiot: answers } },
    events,
  );
}

/**
 * Records the answer to "As this enters, remove all counters from any number of ..." (Sin, Unending Cataclysm, CR 614.12) for the permanent that asked, as `answerResolutionDevour` does
 * for devour, then continues. Null when no such question is waiting.
 */
export function answerResolutionRemoveCounters(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'choosePermanent' || d.purpose !== 'entersRemoveCounters') return null;
  const head = res.queue[0];
  if (head?.kind === 'enterToken' && d.source === res.object) {
    const updated: Instruction = { ...head, removed: chosen };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      [],
    );
  }
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersRemoved: chosen } },
    [],
  );
}

/**
 * Records the answer to "As this enters, exile a card from your graveyard" (Living Lore, CR 614.12, 607.2a) for the permanent that asked, as `answerResolutionRemoveCounters` does, then
 * continues. Null when no such question is waiting.
 */
export function answerResolutionEntersExile(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'chooseCards' || d.purpose !== 'entersExile') return null;
  const head = res.queue[0];
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersExiled: chosen } },
    [],
  );
}

/**
 * Records the answer to "you may discard a land card instead" (Mox Diamond, CR 614.12, 701.9) for the permanent that asked, then continues. A card chosen is discarded here, as the answer is
 * taken, so that the discard is one like any other (madness, the log of discards, the `discarded` event); the permanent then enters. With none chosen the move puts it into its owner's
 * graveyard. Null when no such question is waiting.
 */
export function answerResolutionEntersDiscard(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'chooseCards' || d.purpose !== 'entersDiscard') return null;
  const head = res.queue[0];
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  let next: GameState = { ...state, pending: null };
  const events: GameEvent[] = [];
  const done: ObjectId[] = [];
  // Library of Leng: this discard is an effect's, so it runs as one (with its question) before the permanent goes on entering.
  if (chosen.length > 0 && mayDiscardToTop(state, d.seat)) {
    const discard: Instruction = { kind: 'discard', seat: d.seat, count: chosen.length, chosen };
    return continueResolution(
      { ...next, resolution: { ...res, entersDiscarded: chosen, queue: [discard, ...res.queue] } },
      events,
    );
  }
  for (const id of chosen) {
    const discarded = discardOne(next, d.seat, id);
    if (discarded === null) continue;
    next = discarded.state;
    events.push(...discarded.events);
    done.push(id);
  }
  return continueResolution({ ...next, resolution: { ...res, entersDiscarded: done } }, events);
}

/**
 * Records the answer to devour's "you may sacrifice any number of creatures" (CR 702.82a, D-185) for the permanent that asked, as
 * `answerResolutionRiot` does for riot, then continues. Null when no such question is waiting.
 */
export function answerResolutionDevour(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'choosePermanent' || d.purpose !== 'devour') return null;
  const head = res.queue[0];
  if (head?.kind === 'enterToken' && d.source === res.object) {
    const updated: Instruction = { ...head, devoured: chosen };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      [],
    );
  }
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersDevour: chosen } },
    [],
  );
}

/**
 * Records the permanent that a permanent entering as a copy of an Aura chooses to enchant (CR 303.4f, Mirrormade) for the move or the spell that asked, then continues. Null when no
 * such question waits (an Aura an effect puts onto the battlefield asks through `auraEntry`, a token through `enterToken`).
 */
export function answerResolutionEntersAuraHost(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  const [host] = chosen;
  if (!res || d?.kind !== 'choosePermanent' || d.purpose !== 'auraHost' || host === undefined) {
    return null;
  }
  const head = res.queue[0];
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source || d.subject !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersAuraHost: host } },
    [],
  );
}

/**
 * Records the answer to "As this enters, you may have it become a copy of any creature on the battlefield" (CR 707.9, D-151) for the permanent that
 * asked: the head of the queue when it is a move, or the spell resolving when the queue is empty, then continues. Null when no such question waits.
 */
export function answerResolutionEntersCopy(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (
    !res ||
    d?.kind !== 'choosePermanent' ||
    (d.purpose !== 'entersCopy' && d.purpose !== 'entersCopyOther')
  ) {
    return null;
  }
  const head = res.queue[0];
  // A token that is a copy of a permanent that may enter as a copy asks about the spell or ability that creates it (D-225).
  const entering =
    head === undefined
      ? res.object
      : head.kind === 'move'
        ? head.object
        : head.kind === 'enterToken'
          ? res.object
          : null;
  if (entering !== d.source) return null;
  // The Mimeoplasm (CR 707.9b): the second question of "exile two creature cards from graveyards" names the other card, whose power gives the counters.
  const answered =
    d.purpose === 'entersCopyOther'
      ? chosen[0] === undefined
        ? res
        : { ...res, entersCopyOther: chosen[0] }
      : { ...res, entersCopy: chosen[0] ?? null };
  return continueResolution({ ...state, pending: null, resolution: answered }, []);
}

/**
 * Records the creature the controller of a resolving spell with Cipher chose to encode the card on (CR 702.99; none is a legal answer), then continues: the spell is then put into exile
 * or the graveyard. Null when no such question waits.
 */
export function answerResolutionCipher(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'choosePermanent' || d.purpose !== 'cipher') return null;
  if (d.source !== res.object) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, cipherOn: chosen[0] ?? null } },
    [],
  );
}

/**
 * Records where the controller of a resolving mutating creature spell put it (CR 702.140c: `over` the creature or `under` it), then continues: the spell merges with its target. Null when
 * no such question waits or the answer is not one of its options.
 */
export function answerResolutionMutate(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (!res || d?.kind !== 'chooseOption' || d.purpose !== 'mutatePosition') return null;
  if (d.source !== res.object || (option !== 'over' && option !== 'under')) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, mutateOver: option === 'over' } },
    [],
  );
}

/**
 * Records the card the player chose to reveal (CR 701.20a, D-225) for the move or the token that asked: the head of the queue when it is an `enterToken` (which
 * keeps it) or a move (the resolution keeps it), or the spell resolving when the queue is empty, then continues. Null when no such question waits.
 */
export function answerResolutionReveal(
  state: GameState,
  chosen: readonly ObjectId[],
): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  const [card] = chosen;
  if (!res || d?.kind !== 'chooseCards' || d.purpose !== 'reveal' || card === undefined) {
    return null;
  }
  const head = res.queue[0];
  if (head?.kind === 'enterToken' && d.source === res.object) {
    const updated: Instruction = { ...head, revealed: card };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      [],
    );
  }
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, entersRevealed: card } },
    [],
  );
}

/**
 * Records the answer to "reselect which player or permanent a creature is attacking" (CR 508.7, D-139) on the instruction that asked,
 * then continues. Null when no such question is waiting.
 */
export function answerResolutionReselect(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'reselectAttack') return null;
  const updated: Instruction = { ...head, chosen: option };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the opponent the controller chose for a permanent (`assignControlToOpponents`, issue 81, Dack Fayden) on the instruction that asked, and continues. Null when no such question is waiting.
 */
export function answerResolutionAssign(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'assignControl') return null;
  const updated: Instruction = { ...head, chosen: option };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the life total the controller chose for a player (`redistributeLifeTotals`, Reverse the Sands) on the instruction that asked, and continues. Null when no such question is waiting. */
export function answerResolutionRedistribute(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'redistributeLife') return null;
  const updated: Instruction = { ...head, chosen: option };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the player chosen by "Choose a player with the most life or tied for most life" (The Black Gate, CR 608.2d) on the instruction that asked, and continues. Null when no such question is waiting. */
export function answerResolutionChoosePlayer(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'choosePlayer' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'playerChoice' ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const seat = Number(option.slice('seat:'.length));
  const updated: Instruction = { ...head, chosen: seat };
  // "Secretly choose an opponent" (Stalking Leonin): the log says nothing of the answer (`secretlyChose` tells that one was made).
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    head.secret === true ? [] : [event],
  );
}

/**
 * Records the protector the controller chose as a battle entered (CR 310.9a, 310.12a) for the move that asked: the head of the queue when it is a move, or the spell resolving when the
 * queue is empty, then continues. Null when no such question is waiting or the answer is not one of its options.
 */
export function answerResolutionProtector(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const d = state.pending;
  if (
    !res ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'protector' ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const head = res.queue[0];
  const entering = head === undefined ? res.object : head.kind === 'move' ? head.object : null;
  if (entering !== d.source) return null;
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    {
      ...state,
      pending: null,
      resolution: { ...res, entersProtector: Number(option.slice('seat:'.length)) },
    },
    [event],
  );
}

/** Records the opponent the controller chose for the effect "an opponent ..." about to start (CR 608.2d, 801.5b) on the instruction that asked, and continues. Null when no such question is waiting. */
export function answerResolutionChooseOpponent(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseOpponent' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'chooseOpponent' ||
    !d.options.includes(option)
  ) {
    return null;
  }
  const updated: Instruction = { ...head, chosen: Number(option.slice('seat:'.length)) };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}

/**
 * Records the room a venturing player chose among the arrows leaving the room their venture marker is on (CR 701.49b, 309.5a), or the dungeon a player venturing into the dungeon chose to
 * enter (CR 701.49a, 701.49c), on the instruction that asked, and continues. Null when no such question is waiting or the answer is not one of its options.
 */
export function answerResolutionDungeonRoom(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'venture' ||
    d?.kind !== 'chooseOption' ||
    (d.purpose !== 'dungeonRoom' && d.purpose !== 'dungeon') ||
    !d.options.includes(option)
  ) {
    return null;
  }
  let updated: Instruction;
  if (d.purpose === 'dungeon') {
    const dungeon = dungeonChosen(option);
    if (dungeon === null || head.chosenDungeon !== undefined) return null;
    updated = { ...head, chosenDungeon: dungeon };
  } else {
    const here = state.seats[head.seat]?.dungeon;
    const room = here === undefined ? null : roomChosen(here.dungeon, option);
    if (room === null || head.chosen !== null) return null;
    updated = { ...head, chosen: room };
  }
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}

/** Records the opponent the controller chose to clash with (CR 701.30b) on the instruction that asked, and continues. Null when no such question is waiting. */
export function answerResolutionClashOpponent(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'clash') return null;
  const updated: Instruction = { ...head, chosen: option };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the answer of a clashing player (CR 701.30a, 701.30c): put the card they revealed on the bottom of their library, or not. Null when no such question is waiting. */
export function answerResolutionClash(state: GameState, accept: boolean): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const asked = state.pending;
  if (!res || head?.kind !== 'clash' || asked?.kind !== 'confirmOptional') return null;
  const updated: Instruction = {
    ...head,
    decisions: [...head.decisions, { seat: asked.seat, bottom: accept }],
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to "create a Food token or a Treasure token" (CR 608.2d, D-175) on the instruction that asked: the index of the
 * option whose words were chosen. Then continues. Null when no such question is waiting.
 */
export function answerResolutionChooseOne(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'chooseOne') return null;
  const found = head.options.findIndex((o) => o.label === option);
  // An optional choice (Hylda group 3) also takes "Do nothing", the index past the offered instructions.
  const index =
    found < 0 && head.optional === true && option === DECLINE_OPTION ? head.options.length : found;
  if (index < 0) return null;
  const updated: Instruction = { ...head, chosen: index };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the color chosen by a resolving "Choose a color" (CR 105.1, 608.2d) and continues the resolution; null when no such question is waiting. */
export function answerResolutionColor(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseColor' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'resolvingColor' ||
    !d.options.includes(option)
  )
    return null;
  const updated: Instruction = { ...head, chosen: option };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  if (head.forAttach !== undefined) {
    // Sanctuary Blade: the color goes on the instruction that attaches the Equipment.
    const color = COLORS.find((c) => c === option);
    if (color === undefined) return null;
    const queue = withAttachAnswer(res.queue.slice(1), head.forAttach, { color });
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...queue] } },
      [event],
    );
  }
  return continueResolution(
    {
      ...state,
      pending: null,
      resolution: { ...res, chosenColor: option, queue: [updated, ...res.queue.slice(1)] },
    },
    [event],
  );
}

/** Records the kind of counter chosen by a resolving `chooseCounterKind` (CR 122.1, 608.2d) and continues the resolution; null when no such question is waiting. */
export function answerResolutionCounterKind(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseCounterKind' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'resolvingCounterKind' ||
    !d.options.includes(option)
  )
    return null;
  const updated: Instruction = { ...head, chosen: option };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}

/** Records the counter change chosen by a resolving `changeChosenCounter` (CR 122.1, 608.2d) and continues the resolution; null when no such question is waiting. */
export function answerResolutionCounterChange(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'changeChosenCounter' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'resolvingCounterChange' ||
    !d.options.includes(option)
  )
    return null;
  const updated: Instruction = { ...head, chosen: option };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}

/** Records the commander mana value chosen by a resolving `chooseCommanderValue` (CR 608.2d) and continues the resolution; null when no such question is waiting. */
export function answerResolutionCommanderValue(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseCommanderValue' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'resolvingValue' ||
    !d.options.includes(option)
  )
    return null;
  const updated: Instruction = { ...head, chosen: Number(option) };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: 'number',
    option,
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [event],
  );
}

/** Records the creature type chosen by a resolving instruction and continues its spell. */
export function answerResolutionCreatureType(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseCreatureType' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    (d.purpose !== 'creatureType' && d.purpose !== 'resolvingCardType') ||
    !d.options.includes(option)
  )
    return null;
  const updated: Instruction = { ...head, chosen: option };
  // CR 110.4, 608.2d (Creeping Renaissance): "Choose a permanent type" is kept as the card type `chosenCardType` reads, not as a creature type.
  if (head.permanentType === true) {
    return continueResolution(
      {
        ...state,
        pending: null,
        resolution: { ...res, chosenCardType: option, queue: [updated, ...res.queue.slice(1)] },
      },
      [{ kind: 'optionChosen', seat: d.seat, source: d.source, purpose: d.purpose, option }],
    );
  }
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  if (head.forAttach !== undefined) {
    // Psychic Paper: the creature type goes on the instruction that attaches the Equipment.
    const queue = withAttachAnswer(res.queue.slice(1), head.forAttach, { creatureType: option });
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...queue] } },
      [event],
    );
  }
  return continueResolution(
    {
      ...state,
      pending: null,
      resolution: {
        ...res,
        chosenCreatureType: option,
        ...(head.seat === undefined
          ? {}
          : {
              chosenCreatureTypes: [...(res.chosenCreatureTypes ?? []), option],
              chosenCreatureTypeBySeat: { ...res.chosenCreatureTypeBySeat, [head.seat]: option },
            }),
        queue: [updated, ...res.queue.slice(1)],
      },
    },
    [event],
  );
}

/**
 * Records the answer to "gains protection from the color of your choice" (CR 702.16, 608.2d, D-451) on the instruction that asked: the color chosen. Then continues.
 * Null when no such question is waiting or the answer is not one of the five colors.
 */
export function answerResolutionProtectionColor(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'protectionColor') return null;
  const color = colorOfAnswer(option);
  if (color === null) return null;
  const updated: Instruction = { ...head, chosen: color };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to "Remove any number of counters ..." / "Move a counter ..." (CR 122.1, 122.5, 608.2d): the option chosen among the counters that may be taken, or the one that stops,
 * on the `counterPick` instruction that asked. Then continues. Null when no such question is waiting or the answer is not one of its options.
 */
export function answerResolutionCounterPick(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'counterPick') return null;
  const updated: Instruction = { ...head, chosen: option };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to "gains protection from the card type of your choice" (CR 702.16a, 608.2d, D-514) on the instruction that asked: the card type chosen. Then continues.
 * Null when no such question is waiting or the answer is not one of the nine card types.
 */
export function answerResolutionProtectionCardType(
  state: GameState,
  option: string,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'protectionCardType') return null;
  const type = cardTypeOfAnswer(option);
  if (type === null) return null;
  const updated: Instruction = { ...head, chosen: type };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/**
 * Records the answer to a replacement question (CR 616.1, D-191) about the damage of the instruction at the head of the queue: the key is
 * added to the answers so far, and the instruction runs again from the state it began with, to its next question or to the end. Null when
 * no resolution is waiting.
 */
export function answerResolutionReplacement(
  state: GameState,
  option: string,
  chosen: GameEvent,
): ResolveOutcome | null {
  const res = state.resolution;
  if (!res || res.queue[0] === undefined) return null;
  const damageAnswers = [...(res.damageAnswers ?? []), option];
  return continueResolution({ ...state, pending: null, resolution: { ...res, damageAnswers } }, [
    chosen,
  ]);
}

/** Records the owner's answer to the dredge question (CR 702.52a, issue 102) on the `draw` instruction that asked, then continues (`rules/draw.ts` acts on it). */
export function answerResolutionDredge(
  state: GameState,
  card: ObjectId,
  accepted: boolean,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'draw') return null;
  const updated: Instruction = { ...head, dredgeAnswer: { card, accepted } };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the choice of the replacement of a draw to apply first (CR 616.1, `rules/draw-order.ts`) on the `draw` instruction that asked, then continues (`rules/draw.ts` applies it). */
export function answerResolutionDrawOrder(
  state: GameState,
  key: string,
  optional: ObjectId | null,
  chosen: GameEvent,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'draw') return null;
  // An optional replacement applied first is accepted as the plain question would have been; one that is not leaves the others to the plan's first row.
  const updated: Instruction = {
    ...head,
    orderChoice: key,
    ...(optional === null ? {} : { dredgeAnswer: { card: optional, accepted: true } }),
  };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [chosen],
  );
}

/** Records the owner's answer to "land or nonland" (CR 614.1a, Abundance) on the `draw` instruction that asked, then continues (`rules/draw.ts` reveals the cards). */
export function answerResolutionRevealKind(
  state: GameState,
  kind: 'land' | 'nonland',
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'draw') return null;
  const updated: Instruction = { ...head, revealKind: kind };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** Records the owner's answer to CR 903.9b on the instruction that asked, then continues. */
export function answerResolutionCommanderChoice(
  state: GameState,
  object: ObjectId,
  moveToCommandZone: boolean,
): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head === undefined) return null;
  // The question is asked by a move of that object, or by a draw whose top card it is (CR 903.9b).
  // A draw also asks about the card a replacement of it puts into the hand: the one dredged back from the graveyard, or the one an Abundance found in the library.
  // A discard put on top of a library (Library of Leng) asks for each commander.
  if (head.kind === 'discard' && head.toTop?.includes(object)) {
    const updated: Instruction = {
      ...head,
      commanderChoices: { ...head.commanderChoices, [object]: moveToCommandZone },
    };
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
      [],
    );
  }
  const asked =
    head.kind === 'move'
      ? head.object === object
      : head.kind === 'draw' &&
        (getSeat(state, head.seat).library[0] === object ||
          (head.dredgeAnswer?.accepted === true &&
            (head.dredgeAnswer.card === object ||
              getSeat(state, head.seat).library.includes(object))));
  if (!asked || (head.kind !== 'move' && head.kind !== 'draw')) return null;
  const updated: Instruction = { ...head, commanderChoice: moveToCommandZone };
  return continueResolution(
    { ...state, pending: null, resolution: { ...res, queue: [updated, ...res.queue.slice(1)] } },
    [],
  );
}

/** The "counter it unless its controller pays" instruction at the head of the queue, if any. */
function unlessHead(state: GameState) {
  const res = state.resolution;
  const head = res?.queue[0];
  return res && (head?.kind === 'counterUnlessPays' || head?.kind === 'unlessPays')
    ? { res, head }
    : null;
}

function continueUnless(answer: UnlessAnswer, res: ResolutionContext) {
  return continueResolution(
    {
      ...answer.state,
      pending: null,
      resolution: {
        ...res,
        queue: answer.queue,
        // CR 701.21a, 603.12 (Three Dog, Galaxy News DJ): the permanents the payment sacrificed, for "that Aura" of the effect after it.
        ...(answer.sacrificed === undefined
          ? {}
          : { sacrificed: [...(res.sacrificed ?? []), ...answer.sacrificed] }),
      },
    },
    answer.events,
  );
}

/**
 * Records the answer to "pay [cost] or it is countered" (Ward, CR 702.21a): accepting pays the life
 * now and goes on to the mana, declining counters the spell or ability. Null when no such question
 * is waiting. The caller checked that the answer comes from the payer (the decision's seat).
 */
export function answerResolutionUnlessConfirm(
  state: GameState,
  accept: boolean,
): ResolveOutcome | null {
  const found = unlessHead(state);
  const d = state.pending;
  if (!found || d?.kind !== 'confirmOptional' || found.head.stage !== 'ask') return null;
  const { res, head } = found;
  const answer = accept
    ? acceptUnless(state, res, head, d.seat)
    : declineUnless(state, res, head, d.seat, true);
  return continueUnless(answer, res);
}

/**
 * Records the payment of the mana of such a cost: `payAuto` or `payManual`, or `cancel`, which means
 * the payer does not pay and it is countered. An error (the taps do not pay the cost) leaves the
 * question open. Null when no such payment is waiting.
 */
export function answerResolutionUnlessPayment(
  state: GameState,
  action:
    | { readonly kind: 'payAuto' }
    | { readonly kind: 'payManual'; readonly taps: readonly ManualTap[] }
    | { readonly kind: 'cancel' },
): ResolveOutcome | { readonly error: string } | null {
  const found = unlessHead(state);
  const d = state.pending;
  if (!found || d?.kind !== 'payMana' || found.head.stage !== 'pay') return null;
  const { res, head } = found;
  if (action.kind === 'cancel') {
    return continueUnless(declineUnless(state, res, head, d.seat, false), res);
  }
  const paid = payUnlessMana(state, res, head, d.seat, action);
  if ('error' in paid) return paid;
  return continueUnless(paid, res);
}
