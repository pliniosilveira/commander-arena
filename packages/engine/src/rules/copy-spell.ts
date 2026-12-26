/**
 * Copying a spell (CR 707.10, D-129): the instruction `copySpell`, run for the `copySpell` effect ("Copy target
 * instant or sorcery spell. You may choose new targets for the copy.") and for Storm (CR 702.40a).
 *
 * To copy a spell is to put a copy of it onto the stack; the copy is a spell, not a card (`GameObject.copyOf`), and it is
 * not cast (CR 707.10: nothing that triggers on casting sees it, and it is not counted for Storm). It copies the
 * characteristics of the spell (its face) and every decision made for it: modes, targets, the value of X, whether it was
 * kicked and how many times, and the alternative cost it was cast for (CR 707.10). Choices normally made on resolution
 * are not copied (nothing of them is kept), and a copy is not cast from anywhere, so it has no commander tax, no flashback
 * and is not "free". It is owned and controlled by the player who put it on the stack (CR 707.10).
 *
 * The controller of the copy may choose new targets for it when the effect says so (CR 707.10c): the copy is on the stack
 * with the targets of the original, and they are asked a `targets` decision (`forCopy`) whose answer replaces them. The
 * player may leave any number of the targets unchanged even if they are illegal, and new ones must be legal: the
 * decision's `legal` lists both. Nothing is asked when there is only one answer (a spell with no targets, or none to
 * change them to). The copy ceases to exist if it leaves the stack (CR 707.10a, 704.5e: `rules/zones.ts`), and a copy of a
 * permanent spell that resolves becomes a token (CR 707.10f, 608.3f: the same file).
 *
 *   make     creates the next copy, emits `spellCopied`, and goes on to `targets` or, with nothing to choose, finishes it
 *   targets  asks the targets of the copy (the question is public: it changes nothing until it is answered)
 *
 * The same instruction copies an activated ability on the stack ("copy that spell or ability", Unbound Flourishing; CR 707.10): the copy is an ability with the same text, targets and
 * X (`copyObject`), controlled by whoever has it put on the stack, and its new targets are asked the same way (`targetSpecsOf` reads the ability's own slots).
 *
 * (The answer is `rules/copy-spell-answer.ts`: it goes on with the resolution, which this file cannot import.)
 * Both stages are one instruction (`Instruction` `copySpell`) so that a decision can be asked in the middle of a resolution
 * (CR 903.9b, 608.2d) and the resolution go on with the answer.
 */
import type { Ability, Cost } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChosenTarget } from '../state/chosen';
import type { TargetsDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import {
  addToZone,
  allocateObjectId,
  allocateTimestamp,
  printedCard,
  setObject,
} from '../state/ops';
import type { CopySpellExcept, GameObject, GameState, ResolutionContext } from '../state/types';
import { becameTargetEvents } from './becomes-target';
import { type CopyCandidateQuery, copyCandidates, copyTargetCandidates } from './copy-candidates';
import { extraCopiesFor } from './copy-extra';
import { type CopySpellInstruction, copiedSpell, grantKeywordsToSpells } from './copy-source';
import { modalOfAbility, modalOfSpellText, specModes } from './modes';
import { canPayUnless } from './pay-unless';
import { hasRestriction } from './restrictions';
import { type SelectContext, sameTarget } from './select';
import { done, type StepOutcome } from './step-outcome';
import { targetChoiceSpecs } from './target-choice';
import { faceOf, targetSpecsOf } from './target-specs';

/** Runs one stage of the copy instruction. */
export function runCopySpell(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome {
  if (ins.stage === 'each') return expandEach(state, res, ins);
  if (ins.stage === 'choose') return chooseAndPay(state, res, ins);
  if (ins.stage === 'make') return replacedMake(state, res, ins) ?? makeCopy(state, res, ins);
  return askTargets(state, res, ins);
}

/**
 * CR 707.10, 614.1a, 614.5 (Twinning Staff): "If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the
 * additional copy." The copying of a spell by the player the copies belong to, when it first comes up (`replaced` is not set), becomes the same copies and, after them, one more with
 * new targets for each such effect the player has. A copy of an ability on the stack is not a copy of a spell, and a copy made for one permanent the spell could target (D-438, Feather)
 * is not replaced (docs/ROADMAP.md). Null when nothing replaces it.
 */
function replacedMake(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome | null {
  if (
    ins.replaced === true ||
    ins.count <= 0 ||
    ins.retarget !== undefined ||
    ins.retargetSeat !== undefined
  ) {
    return null;
  }
  const original = copiedSpell(state, ins.spell);
  if (original === null || original.stack?.kind !== 'spell') return null;
  const extra = extraCopiesFor(state, ins.controller ?? res.controller);
  if (extra === 0) return null;
  const more: CopySpellInstruction[] = Array.from({ length: extra }, () => ({
    ...ins,
    count: 1,
    newTargets: 'may' as const,
    replaced: true as const,
  }));
  return done(state, [], [{ ...ins, replaced: true as const }, ...more]);
}

/** What names the permanents a copy could be aimed at, read from the resolution and the instruction. */
function queryOf(res: ResolutionContext, ins: CopySpellInstruction): CopyCandidateQuery {
  return {
    copier: ins.controller ?? res.controller,
    controller: res.controller,
    source: res.source,
    ...(res.triggerPlayer === undefined ? {} : { triggerPlayer: res.triggerPlayer }),
    ...(ins.forEach === undefined ? {} : { forEach: ins.forEach }),
    ...(ins.among === undefined ? {} : { among: ins.among }),
    ...(ins.exceptTargetController === true ? { exceptTargetController: true as const } : {}),
  };
}

/** The instruction that makes the copy of `spell` that has `target` as the target of every instance of the word "target" (CR 707.10e). */
function copyFor(
  ins: CopySpellInstruction,
  target: ObjectId | undefined,
  seat?: SeatId,
): CopySpellInstruction {
  return {
    kind: 'copySpell',
    spell: ins.spell,
    count: 1,
    newTargets: 'no',
    stage: 'make',
    copy: null,
    ...(target === undefined ? {} : { retarget: target }),
    ...(seat === undefined ? {} : { retargetSeat: seat }),
    ...(ins.controller === undefined ? {} : { controller: ins.controller }),
  };
}

/**
 * CR 707.10, 707.10e, 601.2h (Feather, Radiant Arbiter): "you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do,
 * for each of those creatures, copy that spell." The controller chooses among the permanents a copy could be aimed at (none, some or all: a `choosePermanent` decision of purpose
 * 'effect' with no minimum, asked only when there is one to choose); the answer comes back as `chosen`. With none chosen, or when the payer cannot pay for all of them (CR 118.3), nothing
 * more happens; otherwise the payment of the whole cost is asked (`unlessPays` that pays, `cancel` meaning not to), and when it is made a copy is made for each one chosen.
 */
function chooseAndPay(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome {
  const original = copiedSpell(state, ins.spell);
  if (original === null || ins.forEach === undefined) return done(state);
  const copier = ins.controller ?? res.controller;
  const candidates = copyCandidates(state, queryOf(res, ins), original);
  if (candidates.length === 0) return done(state);
  // Exterminator Magmarch (CR 707.10e): "choose one of those permanents": exactly one, taken at once when it is the only one, and the copy is made for it with no payment.
  if (ins.pickOne === true) {
    const [only] = candidates;
    const picked = candidates.length === 1 && only !== undefined ? [only] : ins.chosen;
    if (picked === null || picked === undefined) {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'choosePermanent',
          seat: copier,
          source: res.object,
          purpose: 'effect',
          min: 1,
          max: 1,
          legal: candidates,
        },
      };
    }
    return done(
      state,
      [],
      picked.filter((id) => candidates.includes(id)).map((id) => copyFor(ins, id)),
    );
  }
  if (ins.chosen === null || ins.chosen === undefined) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: copier,
        source: res.object,
        purpose: 'effect',
        min: 0,
        max: candidates.length,
        legal: candidates,
      },
    };
  }
  const chosen = ins.chosen.filter((id) => candidates.includes(id));
  if (chosen.length === 0) return done(state);
  const cost: Cost[] = [{ kind: 'mana', symbols: chosen.flatMap(() => [...(ins.payEach ?? [])]) }];
  if (!canPayUnless(state, copier, cost, res.source)) return done(state);
  return done(
    state,
    [],
    [
      {
        kind: 'unlessPays',
        seat: copier,
        cost,
        stage: 'pay',
        effect: { kind: 'sequence', effects: [] },
        whenPaid: chosen.map((id) => copyFor(ins, id)),
        optional: false,
        ifPaid: true,
      },
    ],
  );
}

/**
 * CR 707.10, 707.10e, 115.3 (D-438): "copy that spell for each other creature you control that the spell could target. Each copy targets a different one of those creatures."
 * The permanents the effect's filter names are looked at in the order of the battlefield; each that is a legal target for every instance of the word "target" the spell's targets stand for
 * (read for the player the copies belong to, with the spell as the source, so that hexproof, shroud, protection and the wording of the slot count) gets a copy that has it, and
 * only it, as the target of each of those instances. One that is not a legal target for one of them gets none (CR 707.10e: the copy is not created). Nothing is asked.
 */
function expandEach(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome {
  const original = copiedSpell(state, ins.spell);
  // CR 707.10e, 115.3 (Radiant Performer): a copy for each other permanent and player the spell or ability could target; the controller of the effect has them put onto the stack.
  if (original !== null && ins.eachOtherTarget === true) {
    const copier = ins.controller ?? res.controller;
    return done(
      state,
      [],
      copyTargetCandidates(state, copier, original).map((t) =>
        t.kind === 'player' ? copyFor(ins, undefined, t.seat) : copyFor(ins, t.id),
      ),
    );
  }
  if (original === null || (ins.forEach === undefined && ins.among === undefined)) {
    return done(state);
  }
  const candidates = copyCandidates(state, queryOf(res, ins), original);
  return done(
    state,
    [],
    candidates.map((id) => copyFor(ins, id)),
  );
}

/**
 * CR 707.10e (D-438, Radiant Performer): the targets of a copy made for one permanent or player: that one is the target of every instance of the word "target", whether the original
 * had a permanent or a player for it.
 */
function retargeted(
  targets: readonly ChosenTarget[],
  object: ObjectId | undefined,
  seat: SeatId | undefined,
): readonly ChosenTarget[] {
  if (seat !== undefined) {
    return targets.map((t) => ({ kind: 'player' as const, seat, specId: t.specId }));
  }
  if (object === undefined) return targets;
  return targets.map((t) =>
    t.kind === 'object'
      ? { ...t, id: object }
      : { kind: 'object' as const, id: object, specId: t.specId },
  );
}

/** CR 707.10: the copy, a spell on the stack with the original's choices, controlled by `controller`. */
function copyObject(
  original: GameObject,
  id: ObjectId,
  timestamp: number,
  controller: GameObject['controller'],
  retarget?: ObjectId,
  gains?: readonly Ability[],
  except?: CopySpellExcept,
  retargetSeat?: SeatId,
): GameObject | null {
  const card = printedCard(original);
  const stack = original.stack;
  if (stack === null) return null;
  if (stack.kind === 'ability') {
    // CR 707.10, 113.7a (Unbound Flourishing): a copy of an ability on the stack is an ability with the same text, targets, modes and X (everything is in `stack`, which is kept),
    // controlled by the player who put it on the stack. It is not a spell and not a card; like every ability it ceases to exist when it leaves the stack.
    return {
      ...original,
      id,
      timestamp,
      owner: controller,
      controller,
      damage: 0,
      stack: {
        ...stack,
        chosenTargets: retargeted(stack.chosenTargets, retarget, retargetSeat),
      },
    };
  }
  if (card === null) return null;
  return {
    id,
    card: null,
    copyOf: card,
    zone: 'stack',
    zoneOwner: null,
    owner: controller,
    controller,
    face: original.face,
    // CR 707.10: the copy of a fused split spell is a fused split spell.
    ...(original.fused === true ? { fused: true as const } : {}),
    tapped: false,
    counters: {},
    damage: 0,
    damagedByDeathtouch: false,
    timestamp,
    token: null,
    attachedTo: null,
    protector: null,
    stack: {
      kind: 'spell',
      source: null,
      abilityIndex: null,
      ability: null,
      // D-438 (CR 707.10e): a copy for each object has that object as the target of every instance of the word "target".
      chosenTargets: retargeted(stack.chosenTargets, retarget, retargetSeat),
      x: stack.x,
      chosenModes: stack.chosenModes,
      castFromCommandZone: false,
      kicked: stack.kicked,
      ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
      ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
      // CR 707.10: the additional costs paid are copied too (the number of times a replicate cost was paid); only casting
      // triggers Replicate, so a copy never copies again.
      ...(stack.replicated === undefined ? {} : { replicated: stack.replicated }),
      // CR 702.47c, 707.10: the spliced text is part of the characteristics of the spell, so a copy of it does what the spliced cards say too (the cards stay in the caster's hand).
      ...(stack.spliced === undefined ? {} : { spliced: stack.spliced }),
      // CR 118.8, 707.10 (Chorus of the Conclave): the mana paid for counters is an additional cost, so the copy has it and its permanent gets those counters.
      ...(stack.anyManaPaid === undefined
        ? {}
        : {
            anyManaPaid: stack.anyManaPaid,
            entersWithCounters: { '+1/+1': stack.anyManaPaid },
          }),
      // CR 702.166b, 707.10: a copy of a bargained spell is bargained.
      ...(stack.bargained === true ? { bargained: true as const } : {}),
      // CR 702.175a, 707.10: whether the offspring cost was paid is copied with the spell.
      ...(stack.offspringPaid === true ? { offspringPaid: true as const } : {}),
      // CR 707.10: the reveal paid as an optional additional cost is copied; what the caster controlled as it was cast is not (a copy is not cast).
      ...(stack.beheld === true ? { beheld: true as const } : {}),
      ...(stack.offspringGranted === true ? { offspringGranted: true as const } : {}),
      // CR 702.174k, 707.10 (D-135): the opponent the gift was promised to is a choice of the spell, copied with it.
      ...(stack.giftTo === undefined ? {} : { giftTo: stack.giftTo }),
      flashback: false,
      // CR 707.10: the alternative cost the spell was cast for is copied (overload changes the text, evoke and dash what
      // the permanent does). Flashback, "free" and the suspend cast are about how it was cast, which a copy is not.
      ...(stack.alt === undefined ? {} : { alt: stack.alt }),
      // CR 707.10: the emerge cost paid is copied with the spell.
      ...(stack.emergeToughness === undefined ? {} : { emergeToughness: stack.emergeToughness }),
      // Nalfeshnee (CR 707.10f, 613.1f): what the token the copy becomes has.
      ...(gains === undefined ? {} : { permanentGains: gains }),
      // Donal (CR 707.9b, 707.10f): the exceptions are part of the copiable values of the copy.
      ...(except === undefined ? {} : { copyExcept: except }),
    },
  };
}

function makeCopy(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome {
  const original = copiedSpell(state, ins.spell);
  if (ins.count <= 0 || original === null) return done(state);
  // "This spell can't be copied." (Display of Power; CR 707.10 unverified for the exact subrule): no effect puts a copy of such a spell on the stack. A "can't" takes precedence
  // (CR 101.2), and a copy of a spell is read from last-known information once it has left the stack, which keeps its abilities.
  if (original.stack?.kind === 'spell' && hasRestriction(state, original, 'cantBeCopied')) {
    return done(state);
  }
  const [id, s1] = allocateObjectId(state);
  const [timestamp, s2] = allocateTimestamp(s1);
  // D-438 (CR 707.10): "that player copies that spell": the copy belongs to the player who has it put onto the stack.
  const copier = ins.controller ?? res.controller;
  const copy = copyObject(
    original,
    id,
    timestamp,
    copier,
    ins.retarget,
    ins.gains,
    ins.except,
    ins.retargetSeat,
  );
  if (copy === null) return done(state);
  const placed = addToZone(setObject(s2, copy), 'stack', null, id);
  // Spinerock Tyrant (CR 707.10, 613.1f): "those spells gain wither": the copy has the keywords too.
  const next =
    ins.copyKeywords === undefined ? placed : grantKeywordsToSpells(placed, [id], ins.copyKeywords);
  const events: GameEvent[] = [
    { kind: 'spellCopied', seat: copier, original: ins.spell, copy: id },
  ];
  const after = { ...ins, count: ins.count - 1, stage: 'make' as const, copy: null };
  if (ins.newTargets === 'may' && hasChoice(next, res, copy)) {
    // The question comes with the copy already on the stack (CR 707.10c); the next copy is made after the answer.
    return done(next, events, [{ ...ins, stage: 'targets', copy: id }]);
  }
  // The copy keeps the targets of the original (CR 707.10), and it becomes a spell that targets them.
  events.push(...becameTargetEvents(next, id, copier));
  return done(next, events, [after]);
}

/** The context the targets of the copy are chosen in: its controller, with the copy as the source (CR 601.2c). */
function copyContext(_res: ResolutionContext, copy: GameObject): SelectContext {
  // D-665 (CR 702.144a): the player a copy belongs to chooses its new targets, whoever controls the ability that made it.
  return { controller: copy.controller, source: copy.id };
}

/**
 * The slots of the question of new targets for `copy` (a copy of a spell, CR 707.10c, or a spell or ability on the stack, CR 115.7d): every legal target as `ctx` reads it, and the
 * targets it has now (a player may leave any of them as they are, CR 115.7d), each slot holding as many as it has (CR 115.7f keeps what it divides). Null with no slot.
 */
export function newTargetSlots(
  state: GameState,
  copy: GameObject,
  ctx: SelectContext,
): TargetsDecision['specs'] | null {
  const specs = targetSpecsOf(state, copy);
  if (specs.length === 0) return null;
  const modal =
    copy.stack?.ability != null
      ? modalOfAbility(copy.stack.ability)
      : modalOfSpellText(faceOf(state, copy)?.spell);
  const current = copy.stack?.chosenTargets ?? [];
  const slots = targetChoiceSpecs(
    state,
    specs,
    ctx,
    modal === null ? undefined : specModes(modal, copy.stack?.chosenModes ?? []),
    // D-386 (CR 707.10): a copy has the X of the spell it copies, so a slot of "X target ..." keeps its number of targets.
    copy.stack?.x ?? 0,
  ).map((slot) => {
    const legal = [
      ...slot.legal,
      ...current.filter(
        (t) => t.specId === slot.specId && !slot.legal.some((l) => sameTarget(l, t)),
      ),
    ];
    const kept = current.filter((t) => t.specId === slot.specId).length;
    if (slot.divide === undefined) return { ...slot, min: kept, max: kept, legal };
    // CR 707.10, 115.7f (D-149): a copy of a spell that divides something keeps the division: the same number of targets, each
    // with the share it has, and no division to announce.
    const { divide: _divide, divideUpTo: _upTo, dividePrevents: _prevents, ...rest } = slot;
    return { ...rest, min: kept, max: kept, keepsDivision: true as const, legal };
  });
  return slots;
}

/** The slots of the question for `copy`: every legal target, and the targets the copy has now (CR 707.10c). */
function copyDecision(
  state: GameState,
  res: ResolutionContext,
  copy: GameObject,
): Omit<TargetsDecision, 'id'> | null {
  const slots = newTargetSlots(state, copy, copyContext(res, copy));
  if (slots === null) return null;
  return {
    kind: 'targets',
    seat: copy.controller,
    source: copy.id,
    specs: slots,
    forCopy: true,
    current: copy.stack?.chosenTargets ?? [],
  };
}

/** How many ways a slot can be filled: the subsets of its legal targets between its bounds. */
export function waysToFill(legal: number, min: number, max: number): number {
  let ways = 0;
  let choose = 1; // C(legal, 0)
  for (let n = 0; n <= Math.min(max, legal); n += 1) {
    if (n >= min) ways += choose;
    choose = (choose * (legal - n)) / (n + 1);
  }
  return ways;
}

/** Whether the controller has anything to choose: more than one answer to the question (CR 707.10c). */
function hasChoice(state: GameState, res: ResolutionContext, copy: GameObject): boolean {
  const decision = copyDecision(state, res, copy);
  if (decision === null) return false;
  return decision.specs.reduce((n, s) => n * waysToFill(s.legal.length, s.min, s.max), 1) > 1;
}

function askTargets(
  state: GameState,
  res: ResolutionContext,
  ins: CopySpellInstruction,
): StepOutcome {
  const copy = ins.copy === null ? undefined : state.objects[ins.copy];
  const decision = copy === undefined ? null : copyDecision(state, res, copy);
  if (decision === null) {
    // Cannot happen: `make` asks only for a copy with slots. The instruction is dropped rather than left pending.
    return done(state);
  }
  return { state, events: [], front: [], needs: decision };
}
