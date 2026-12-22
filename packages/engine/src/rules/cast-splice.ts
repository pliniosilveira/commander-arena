/**
 * Splice onto Arcane (CR 702.47a, 702.47b), the casting half: "You may reveal this card from your hand as you cast an Arcane spell. If you do, that spell gains the text of this card's rules
 * text and you pay [cost] as an additional cost to cast that spell." CR 601.2b puts the announcement after the modes and before the optional costs, so the question comes after the modes
 * (when the spell is modal) and before the kicker: a `chooseCards` decision of purpose `splice` over the cards of the caster's hand that have splice onto Arcane, `forCost` (`cancel`
 * rewinds the cast, CR 733). It is asked only when at least one of those cards can be spliced with the rest of the cost paid (`payableSets`), so a player is never offered what the engine
 * would then refuse. The cards chosen are revealed (CR 701.20) and stay in the hand; they are kept on the spell in the order the player lists them, which is the order their text happens
 * (CR 702.47b, `StackData.spliced`). Their splice costs are added to the total cost (`rules/cast-cost.ts`, CR 601.2f) and their text is run as the spell resolves (`rules/stack.ts`).
 */
import type { Effect } from '../ast/types';
import type { CardId, ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { definitionOf, getObject, getSeat, patchObject, printedCard } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { spliceCostOf } from './alt-costs';
import {
  alternativeOfStack,
  type CostRequest,
  canPayRequest,
  castAs,
  castOrigin,
} from './cast-cost';
import { derive } from './derive';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';

/** The step the cast goes on to once the splice question is settled: the kicker, the replicate count, and so on. */
export type AfterSplice = (state: GameState, events: GameEvent[]) => Result;

/** Whether `card` has "Splice onto Arcane [cost]" printed on its face (CR 702.47a: a static ability that works in the hand). */
function hasSplice(state: GameState, card: CardId): boolean {
  return spliceCostOf(definitionOf(state, card).faces[0] ?? null) !== null;
}

/** The cards of the hand of the caster that could be spliced onto the spell being cast: it must be an Arcane spell (CR 702.47a). */
export function spliceCandidates(state: GameState): ObjectId[] {
  const casting = state.casting;
  if (!casting) return [];
  const spell = getObject(state, casting.object);
  if (!derive(state, spell).subtypes.includes('Arcane')) return [];
  return getSeat(state, casting.seat).hand.filter((id) => {
    const card = printedCard(getObject(state, id));
    return card !== null && hasSplice(state, card);
  });
}

/**
 * Every non-empty set of `candidates` the caster could splice and still pay for the spell with what the cast has settled so far. A set can be paid only when every smaller one inside
 * it can (a splice cost only adds to the total), so the sets are grown a size at a time from the ones already found.
 */
function payableSets(
  state: GameState,
  candidates: readonly ObjectId[],
  request: CostRequest,
): ObjectId[][] {
  const casting = state.casting;
  if (!casting) return [];
  const before = casting.snapshot;
  const cardOf = (id: ObjectId): CardId | null => printedCard(getObject(state, id));
  const payable = (set: readonly ObjectId[]): boolean =>
    canPayRequest(before, casting.seat, request.spell, {
      ...request,
      splices: set.flatMap((id) => cardOf(id) ?? []),
    });
  let level: ObjectId[][] = candidates.filter((id) => payable([id])).map((id) => [id]);
  const found: ObjectId[][] = [...level];
  while (level.length > 0) {
    const next: ObjectId[][] = [];
    for (const set of level) {
      const last = candidates.indexOf(set[set.length - 1] as ObjectId);
      for (const id of candidates.slice(last + 1)) {
        const bigger = [...set, id];
        if (payable(bigger)) next.push(bigger);
      }
    }
    found.push(...next);
    level = next;
  }
  return found;
}

/**
 * CR 601.2b, 702.47a: asks which cards to splice onto the spell, when it is an Arcane spell and the caster holds a splice card whose cost could be paid; otherwise (and once the question
 * is answered) the cast goes on with `next`. The question is not asked while the kicker is being announced ahead of the modes (`kickerFirst` 'pending'): it comes after them.
 */
export function askSplice(state: GameState, events: GameEvent[], next: AfterSplice): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  if (casting.spliceAsked === true || casting.kickerFirst === 'pending') return next(state, events);
  const stackObject = getObject(state, casting.object);
  const stack = stackObject.stack;
  if (!stack) return fail('The spell is not on the stack');
  const settledCasting = { ...casting, spliceAsked: true as const };
  const settled: GameState = { ...state, casting: settledCasting };
  const candidates = spliceCandidates(state);
  if (candidates.length === 0) return next(settled, events);
  // Costs are read from the state before the cast began (`casting.snapshot`), with the card as it was.
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request: CostRequest = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, stackObject.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
  };
  const sets = payableSets(state, candidates, request);
  if (sets.length === 0) return next(settled, events);
  const legal = candidates.filter((id) => sets.some((set) => set.includes(id)));
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      { ...settled, casting: { ...settledCasting, stage: 'splice' as const } },
      {
        kind: 'chooseCards',
        seat: casting.seat,
        source: casting.object,
        purpose: 'splice',
        zone: 'hand',
        legal,
        min: 0,
        max: Math.max(...sets.map((set) => set.length)),
        reveal: true,
        prompt: `Reveal cards with splice to splice onto ${info?.name ?? 'the spell'}, in the order their text happens.`,
        forCost: true,
        payableSets: sets,
      },
    ),
    events,
  );
}

/**
 * The answer to the splice question (CR 601.2b, 702.47a): the cards chosen (the caller checked them against `payableSets`) are revealed and kept on the spell in the order given, then
 * the cast goes on with `next`. None leaves the spell as it is.
 */
export function answerSplice(
  state: GameState,
  chosen: readonly ObjectId[],
  next: AfterSplice,
): Result {
  const casting = state.casting;
  if (casting?.stage !== 'splice') return fail('No cards are being spliced');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const cleared: GameState = { ...state, pending: null };
  if (chosen.length === 0) return next(cleared, []);
  const cards = chosen.flatMap((id) => printedCard(getObject(state, id)) ?? []);
  const names = cards.map((card) => definitionOf(state, card).name);
  const events: GameEvent[] = [
    { kind: 'cardsRevealed', seat: casting.seat, cards, names, from: 'hand' },
    { kind: 'spliced', seat: casting.seat, spell: casting.object, cards, names },
  ];
  return next(
    patchObject(cleared, casting.object, { stack: { ...stack, spliced: cards } }),
    events,
  );
}

/**
 * The spell text of each card spliced onto `spell`, in the order it happens (CR 702.47b, 702.47c, 612.10): what the spell does after its own text as it resolves. A copy of the spell
 * has the cards too (`rules/copy-spell.ts`).
 */
export function splicedEffectsOf(state: GameState, spell: GameObject): Effect[] {
  return (spell.stack?.spliced ?? []).flatMap(
    (card) => definitionOf(state, card).faces[0]?.spell?.effect ?? [],
  );
}
