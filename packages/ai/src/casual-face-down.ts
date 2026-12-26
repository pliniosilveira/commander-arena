/**
 * Face-down permanents (CR 701.40, 708, D-313): the one thing an agent decides about them is turning one of its own face up.
 *
 * An agent sees only its view: its own face-down permanent is a 2/2 creature with `hiddenFace`, `turnFaceUpCost` and `ifFaceUp` (what it would be face up now: power,
 * toughness and keywords); an opponent's is the same 2/2 with a label and nothing of the card, so the agents cannot peek and play against it as against any 2/2. The engine lists
 * the option `turnFaceUp` only when the card is a creature card with a mana cost the player can pay now, so a manifested land or instant is never offered.
 *
 * Turning up is worth doing when the creature gets better: the gain is the evaluator's value of the creature as it would be face up (`ifFaceUp`) minus its value as it is. It costs
 * the mana of the card, which the agent has left after what it wants to cast (the casual agent turns up after its spells, the heuristic agent plans its spells first and
 * turns up with what is left). A creature that would be worse or the same face up (a 1/1, a 2/2 without a keyword) stays face down: nothing is gained, and the card stays hidden.
 */
import type {
  Action,
  ChoosePermanentDecision,
  ConfirmOptionalDecision,
  GameView,
  ObjectId,
  ObjectView,
  PriorityDecision,
} from '@commander-arena/engine';
import { copiedBody, copyDies, counterBonus } from './casual-copied-body';
import { findObject, isCreature } from './casual-view';
import { creatureValue } from './evaluate';

/** The creature must gain at least this much value (score points; a card in hand is worth 1.2) for the mana to be worth spending. */
export const TURN_UP_MARGIN = 0.5;

/** "As this creature enters or is turned face up, you may choose another creature ... it becomes a copy of that creature" (Vesuvan Shapeshifter, CR 708.11): read from the card's own text. */
const COPIES_WHEN_TURNED_UP = /\bis turned face up\b[\s\S]*?\bbecomes? a copy of\b/i;

/** Whether the face-down permanent `o` (its controller's view shows the card's text) becomes a copy of another creature as it is turned face up. */
export const copiesWhenTurnedUp = (o: ObjectView): boolean =>
  o.hiddenFace !== undefined && COPIES_WHEN_TURNED_UP.test(o.hiddenFace.oracleText);

/** What a creature is worth without its counters: a copy does not have them (`copiedBody`), and a permanent that becomes a copy keeps its own. */
const bodyScore = (o: ObjectView): number => {
  const { power, toughness } = copiedBody(o);
  return power * 2 + toughness - (copyDies(o) ? 100 : 0);
};

/**
 * The creature of `legal` a permanent turned face up copies: the one with the most power and toughness, the first listed on a tie. A face-down creature (a 2/2 whose card the view
 * does not show, CR 707.2) is taken only when no face-up one is listed. Undefined when none can be found.
 */
export function bestCopyOf(view: GameView, legal: readonly ObjectId[]): ObjectView | undefined {
  let best: ObjectView | undefined;
  let bestKey = Number.NEGATIVE_INFINITY;
  for (const id of legal) {
    const c = findObject(view, id);
    if (c === undefined) continue;
    const key = bodyScore(c) - (c.faceDown === true ? 1000 : 0);
    if (key > bestKey) {
      best = c;
      bestKey = key;
    }
  }
  return best;
}

/**
 * The answer to the question of what a permanent copies as it is turned face up (`choosePermanent`, purpose `turnUpCopy`, CR 708.11, 707.9): the creature with the most power and
 * toughness (`bestCopyOf`), unless the permanent is already worth more as it is (a copy that is no better is declined, and so is one with nothing to copy).
 */
export function chooseTurnUpCopy(view: GameView, d: ChoosePermanentDecision): Action {
  const best = d.max < 1 ? undefined : bestCopyOf(view, d.legal);
  const subject = d.subject === undefined ? undefined : findObject(view, d.subject);
  const keep = subject !== undefined && best !== undefined && bodyScore(subject) >= bodyScore(best);
  return { kind: 'choosePermanents', objects: best === undefined || keep ? [] : [best.id] };
}

/**
 * What turning `o` face up would add to its value: the creature as it would be face up (`ifFaceUp`) minus the creature as it is. Null when it can't be turned up. A card that copies
 * a creature as it is turned up (`copiesWhenTurnedUp`) is worth the best creature on the battlefield it could copy, not its own 0/0 body; with none to copy it dies as it is turned up
 * (CR 704.5f), so the gain is a loss, and the agent never turns it up.
 */
export function turnUpGain(o: ObjectView, view?: GameView): number | null {
  const up = o.ifFaceUp;
  if (up === undefined) return null;
  if (view !== undefined && copiesWhenTurnedUp(o)) {
    const others = view.battlefield.filter((c) => c.id !== o.id && isCreature(c)).map((c) => c.id);
    const copied = bestCopyOf(view, others);
    if (copied === undefined) return -creatureValue(o);
    const body = copiedBody(copied);
    const own = counterBonus(o);
    return (
      creatureValue({
        ...o,
        power: body.power + own.power,
        toughness: body.toughness + own.toughness,
        keywords: copied.keywords,
      }) - creatureValue(o)
    );
  }
  const faceUp: ObjectView = {
    ...o,
    power: up.power,
    toughness: up.toughness,
    keywords: up.keywords,
  };
  return creatureValue(faceUp) - creatureValue(o);
}

/** The face-down permanents of the viewer that the engine offers to turn up, with what each would gain, the biggest gain first (ties by id). */
export function turnUpCandidates(
  view: GameView,
  d: PriorityDecision,
): { readonly object: ObjectView; readonly gain: number }[] {
  const out: { readonly object: ObjectView; readonly gain: number }[] = [];
  for (const option of d.options) {
    if (option.kind !== 'turnFaceUp') continue;
    const object = view.battlefield.find((o) => o.id === option.object);
    // CR 702.37e (Gift of Doom): a turn-up that sacrifices a permanent is not one the agents make (what it gives up is worth more than the turn-up gains), and so is one that returns permanents to their owners' hands.
    const gain =
      object === undefined ||
      object.turnFaceUpSacrifice === true ||
      object.turnFaceUpReturn !== undefined
        ? null
        : turnUpGain(object, view);
    if (object !== undefined && gain !== null) out.push({ object, gain });
  }
  return out.sort((a, b) => b.gain - a.gain || (a.object.id < b.object.id ? -1 : 1));
}

/**
 * The turn-up the agent makes in its own main phase with the stack empty, or null: the one that gains the most when the gain is worth the mana. Before combat the
 * creature that was turned up can attack as what it is (the permanent is the same object, so it is as ready as it was).
 */
export function chooseTurnFaceUp(view: GameView, d: PriorityDecision): Action | null {
  const mine = view.activeSeat === view.viewer;
  const main = view.step === 'precombatMain' || view.step === 'postcombatMain';
  if (!mine || !main || view.stack.length > 0) return null;
  const best = turnUpCandidates(view, d)[0];
  if (best === undefined || best.gain < TURN_UP_MARGIN) return null;
  return { kind: 'turnFaceUp', object: best.object.id };
}

/**
 * "At the beginning of your upkeep, you may turn this creature face down" (the ability a permanent that copied a creature as it was turned face up has, Vesuvan Shapeshifter,
 * CR 708.11, 707.9a): declined. Turning it down ends the copy and leaves a 2/2, which only a turn up for the morph cost undoes; the agent keeps the copy. Null for any other question.
 */
export function turnSelfFaceDownAnswer(view: GameView, d: ConfirmOptionalDecision): Action | null {
  const effect = findObject(view, d.source)?.ability?.effect;
  return effect?.kind === 'turnFaceDown' && effect.objects.kind === 'this'
    ? { kind: 'declineOptional' }
    : null;
}
