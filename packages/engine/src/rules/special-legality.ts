/**
 * When the special actions of Suspend and Foretell are legal (CR 116.2f, 116.2h, 702.62a, 702.143a, D-128), and
 * what a suspended or foretold card is. Used both to list the options of a priority decision and to validate the
 * action chosen, as every legality function is, so the UI and the AI cannot diverge from the rules.
 *
 * - Suspend (CR 702.62a, 116.2f): "If you could begin to cast this card by putting it onto the stack from your hand,
 *   you may pay [cost] and exile it with N time counters on it." "Could begin to cast" is the timing of the card
 *   (an instant, or a card with flash, any time; anything else in your main phase with an empty stack) and that no
 *   effect stops it being cast (CR 702.62c: split second is the one the engine has). It does not ask for a legal
 *   target or for the mana cost of the spell: those are looked at when it is cast, at CR 601.2c and 601.2f.
 * - Foretell (CR 702.143a, 116.2h): "Any time a player has priority during their turn, that player may pay {2} and
 *   exile a card with foretell from their hand face down." It has no timing but "your turn".
 * Both cost mana the player must be able to pay now, and neither uses the stack.
 */
import type { Cost } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import { getObject, getSeat, zoneList } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { manaSymbolsOf, namedAlternativeCostOf } from './alt-costs';
import { castAs, reduceGeneric } from './cast-cost';
import { castForbiddenByOpponentsPermanent, castHeldToSorceryTiming } from './cast-restrictions';
import { controllerOf } from './control';
import { derive } from './derive';
import { foretellBoostSources, foretellFreeSources, plotReductionSources } from './derive-statics';
import { faceOf, hasSorceryTiming, timingAllows } from './legality';
import { planFor } from './mana-engine';
import { searchLockCost } from './search-lock';
import { splitSecondOnStack } from './split-second';
import { controlsStatic } from './statics';
import { largestPayableX, withX } from './x-value';

/** The mana of the foretell special action (CR 702.143a). */
export const FORETELL_ACTION_COST: readonly string[] = ['2'];

/** The suspend ability a face prints (CR 702.62a): its number of time counters and its cost, or null. */
export function suspendOf(
  face: CardFace | null,
): { readonly count: number | 'X'; readonly cost: readonly Cost[] } | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind === 'keyword' && a.keyword.kind === 'suspend') {
      return { count: a.keyword.count, cost: a.keyword.cost };
    }
  }
  return null;
}

/** The plot ability a face prints (CR 702.170a): its cost, or null. */
export function plotOf(face: CardFace | null): { readonly cost: readonly Cost[] } | null {
  for (const a of face?.abilities ?? []) {
    if (a.kind === 'keyword' && a.keyword.kind === 'plot') return { cost: a.keyword.cost };
  }
  return null;
}

/** The foretell cost a face lists (CR 702.143a): what casting the card from exile costs, or null. */
export function foretellCostOf(face: CardFace | null): readonly Cost[] | null {
  return namedAlternativeCostOf(face, 'foretell');
}

/** Whether the card in the hand of `seat` could begin to be cast now as its front face (CR 702.62a, 702.62c). */
function couldBeginToCast(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'hand' || obj.owner !== seat || obj.card === null) return false;
  if (splitSecondOnStack(state)) return false; // CR 702.62c: an effect that stops it being cast
  const spell = castAs(obj, seat, 0);
  if (derive(state, spell).types.includes('land')) return false;
  // CR 101.2, 702.62a (Silence ruling: a player who can't cast a spell can't suspend a card): "can't" beats "can".
  if (castForbiddenByOpponentsPermanent(state, seat, spell)) return false;
  // CR 702.62a, 307.1: with "only any time they could cast a sorcery", a card that could be cast now only as an instant can't be suspended now.
  if (!hasSorceryTiming(state, seat) && castHeldToSorceryTiming(state, seat)) return false;
  return timingAllows(state, seat, spell);
}

/** Whether `seat` can pay the mana of a special action now (the planner of every payment). `foretell`: the cost of foretelling a card, which mana restricted to foretelling may pay (CR 106.6). */
function canPay(
  state: GameState,
  seat: SeatId,
  symbols: readonly string[],
  foretell = false,
): boolean {
  return (
    symbols.length === 0 ||
    planFor(
      state,
      seat,
      symbols,
      foretell ? { ability: true, foretell: true } : { ability: true },
    ) !== null
  );
}

/** The mana of the suspend action of this card (CR 702.62a), or null when it has no suspend. */
export function suspendSymbols(state: GameState, obj: GameObject): readonly string[] | null {
  const suspend = suspendOf(faceOf(state, obj));
  // {0} is no mana to pay (a cost of "Suspend 3—{0}" is taken without a payment).
  return suspend === null ? null : manaSymbolsOf(suspend.cost).filter((s) => s !== '0');
}

/** CR 702.62a, 116.2f: whether `seat` may suspend `obj` now. */
export function canSuspend(state: GameState, seat: SeatId, obj: GameObject): boolean {
  const symbols = suspendSymbols(state, obj);
  if (symbols === null || !couldBeginToCast(state, seat, obj)) return false;
  // CR 107.3d: "X can't be 0", so a suspend X needs a cost payable with X 1.
  return canPay(state, seat, withX(symbols, 1));
}

/** CR 107.3d: the most X the seat could pay as the suspend cost of a "Suspend X" card, whose symbols have the {X}. */
export function largestSuspendX(
  state: GameState,
  seat: SeatId,
  symbols: readonly string[],
): number {
  return largestPayableX((x) => canPay(state, seat, withX(symbols, x)));
}

/** The cards in the hand of `seat` it may suspend now, in hand order. */
export function suspendableObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'hand', seat).filter((id) =>
    canSuspend(state, seat, getObject(state, id)),
  );
}

/**
 * The mana of the special action of foretelling a card for `seat` now (CR 702.143a, 116.2h): {2}, or nothing for the first card they foretell this turn when a permanent they control says
 * it costs {0} (Ranar the Ever-Watchful, CR 118.9: a replaced cost, so nothing that raises it applies).
 */
export function foretellActionCost(state: GameState, seat: SeatId): readonly string[] {
  const first = !(state.turnLog.foretold ?? []).includes(seat);
  if (first && foretellFreeSources(state).some((o) => controllerOf(state, o) === seat)) return [];
  // CR 118.7, 118.7a (Cosmos Charger): "Foretelling cards from your hand costs {1} less": generic mana off the {2}, every instance, never below {0}; after a replaced cost above.
  let less = 0;
  for (const source of foretellBoostSources(state)) {
    if (controllerOf(state, source.object) === seat) less += source.amount;
  }
  return less === 0 ? FORETELL_ACTION_COST : reduceGeneric(FORETELL_ACTION_COST, less);
}

/** Whether a permanent `seat` controls lets them foretell on any player's turn (Cosmos Charger: "can be done on any player's turn", CR 702.143a, 116.2h). */
function foretellsAnyTurn(state: GameState, seat: SeatId): boolean {
  return foretellBoostSources(state).some(
    (s) => s.anyTurn && controllerOf(state, s.object) === seat,
  );
}

/**
 * CR 702.143a, 116.2h: whether `seat` may foretell `obj` now: it is their turn (or a permanent they control lets them on any player's turn) and they can pay the cost of the action.
 * They hold priority whenever this is asked (the options of a priority decision, and the action taken from one).
 */
export function canForetell(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'hand' || obj.owner !== seat || obj.card === null) return false;
  if (state.turn.activeSeat !== seat && !foretellsAnyTurn(state, seat)) return false;
  if (foretellCostOf(faceOf(state, obj)) === null) return false;
  if (derive(state, castAs(obj, seat, 0)).types.includes('land')) return false;
  return canPay(state, seat, foretellActionCost(state, seat), true);
}

/** The cards in the hand of `seat` it may foretell now, in hand order. */
export function foretellableObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'hand', seat).filter((id) =>
    canForetell(state, seat, getObject(state, id)),
  );
}

/** A card of the seat's own that is in exile foretold (face down, CR 702.143a): whoever it is, only its owner may look. */
export function isForetold(obj: GameObject): boolean {
  return obj.zone === 'exile' && obj.foretoldTurn !== undefined;
}

/**
 * Whether `obj` is the top card of its owner's library (CR 401.1): where "The top card of your library has plot" (`topCardHasPlotOfManaCost`) and "You may plot nonland cards from
 * the top of your library" (`plotFromTopOfLibrary`) look.
 */
function isTopOfLibrary(state: GameState, obj: GameObject): boolean {
  return obj.zone === 'library' && getSeat(state, obj.owner).library[0] === obj.id;
}

/**
 * The mana of the plot action of this card (CR 702.170a), or null when it has no such plot. `byManaCost` (Fblthp, Lost on the Range): the plot the card has as the top card of its
 * owner's library from `topCardHasPlotOfManaCost`, whose cost is its mana cost: an {X} in it is 0 (CR 107.3d: the player chooses X, and no value but 0 is of use to them), and a card with
 * no mana cost has an unpayable plot cost (CR 202.1b, 118.6), so null. Otherwise the plot the card prints.
 */
export function plotSymbols(
  state: GameState,
  obj: GameObject,
  byManaCost = false,
): readonly string[] | null {
  if (byManaCost) {
    if (
      !isTopOfLibrary(state, obj) ||
      !controlsStatic(state, obj.owner, 'topCardHasPlotOfManaCost')
    )
      return null;
    const manaCost = derive(state, obj).manaCost;
    if (manaCost === null || manaCost === undefined || manaCost.length === 0) return null;
    return withX(manaCost, 0).filter((s) => s !== '0');
  }
  const plot = plotOf(faceOf(state, obj));
  if (plot === null) return null;
  const symbols = manaSymbolsOf(plot.cost).filter((s) => s !== '0');
  // CR 702.170f: a card plotted from another zone than the hand is not "plotted from your hand", so the reduction below does not apply to it.
  if (obj.zone !== 'hand') return symbols;
  // CR 702.170a, 118.7 (Doc Aurlock, Grizzled Genius): "Plotting cards from your hand costs {2} less": generic mana only, for the cards of the permanent's controller.
  let less = 0;
  for (const source of plotReductionSources(state)) {
    if (controllerOf(state, source.object) === obj.owner) less += source.amount;
  }
  return less === 0 ? symbols : reduceGeneric(symbols, less);
}

/**
 * CR 702.170a-b: whether `seat` may plot `obj` now: any time they have priority during their main phase with the stack empty, and they can pay the plot cost. The card is in their hand,
 * or it is a nonland card on top of their library while they control a permanent that says "You may plot nonland cards from the top of your library" (CR 702.170f). `byManaCost`: with
 * the plot whose cost is its mana cost (`plotSymbols`).
 */
export function canPlot(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  byManaCost = false,
): boolean {
  if (obj.owner !== seat || obj.card === null) return false;
  const fromLibrary =
    isTopOfLibrary(state, obj) && controlsStatic(state, seat, 'plotFromTopOfLibrary');
  if (obj.zone !== 'hand' && !fromLibrary) return false;
  if (!hasSorceryTiming(state, seat)) return false;
  const symbols = plotSymbols(state, obj, byManaCost);
  if (symbols === null) return false;
  if (derive(state, castAs(obj, seat, 0)).types.includes('land')) return false;
  return canPay(state, seat, symbols);
}

/** One plot action `seat` may take now: the card, and `byManaCost` for the plot whose cost is its mana cost (CR 702.170a). */
export interface PlotOption {
  readonly object: ObjectId;
  readonly byManaCost?: true;
}

/**
 * The plot actions `seat` may take now: the cards of their hand, in hand order, then the top card of their library, with its own plot and with the one whose cost is its mana cost
 * (Fblthp, Lost on the Range ruling: a card with plot of its own may be plotted with either cost).
 */
export function plotOptions(state: GameState, seat: SeatId): PlotOption[] {
  const out: PlotOption[] = zoneList(state, 'hand', seat)
    .filter((id) => canPlot(state, seat, getObject(state, id)))
    .map((object) => ({ object }));
  const top = getSeat(state, seat).library[0];
  if (top !== undefined) {
    const obj = getObject(state, top);
    if (canPlot(state, seat, obj)) out.push({ object: top });
    if (canPlot(state, seat, obj, true)) out.push({ object: top, byManaCost: true });
  }
  return out;
}

/** The mana of the special action that ignores the search lock of `object` (CR 116.2d), or null when `seat` has nothing to ignore there. */
export function ignoreLockSymbols(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
): readonly string[] | null {
  const cost = searchLockCost(state, seat, object);
  return cost === null ? null : manaSymbolsOf(cost).filter((s) => s !== '0');
}

/** CR 116.2d: whether `seat`, with priority, may pay now to ignore the lock of `object`. */
export function canIgnoreSearchLock(state: GameState, seat: SeatId, object: ObjectId): boolean {
  const symbols = ignoreLockSymbols(state, seat, object);
  return symbols !== null && canPay(state, seat, symbols);
}

/** The mana of the special action (CR 702.139a). */
export const COMPANION_ACTION_COST: readonly string[] = ['3'];

/**
 * CR 116.2g, 702.139a: whether `seat` may bring its companion into its hand now. Sorcery timing is exactly "during a main phase of
 * their turn with an empty stack" (CR 117.1a), and the seat must have priority and be able to pay {3} now.
 */
export function canBringCompanion(state: GameState, seat: SeatId): boolean {
  const companion = state.seats[seat]?.companion;
  if (companion === undefined || companion.brought) return false;
  if (state.turn.prioritySeat !== seat || !hasSorceryTiming(state, seat)) return false;
  return planFor(state, seat, COMPANION_ACTION_COST, { ability: true }) !== null;
}
