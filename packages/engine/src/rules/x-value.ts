/**
 * X in costs (CR 107.3, D-103): what a cost's X is made of, how it is paid once announced, and how
 * the largest value a player could pay is found.
 *
 * CR 107.3a: if a spell or activated ability has an {X} in its mana cost, alternative cost,
 * additional cost or activation cost, and the text does not define X, its controller announces X as
 * the spell is cast or the ability activated (CR 601.2b, 602.2b). While it is on the stack every X in
 * its costs equals the announced value. So the total cost (CR 601.2f) holds X generic mana for each
 * {X} of the mana cost, X life for each "pay X life" and X cards of the hand to discard for each "discard X cards"
 * (D-386). Cost reductions apply to the total, which
 * already has X in it (`rules/cast-cost.ts`).
 */
import type { CastAlternativeKind } from '../ast/features';
import type { Cost } from '../ast/types';
import type { CardFace } from '../cards/definition';
import {
  flashbackCostOf,
  kickerCostOf,
  madnessCostOfFace,
  manaSymbolsOf,
  namedAlternativeCostOf,
} from './alt-costs';

/** How much each point of X costs: generic mana (one per {X} symbol) and life ("pay X life"). */
export interface XCost {
  readonly mana: number;
  readonly life: number;
  /** Loyalty counters for each point of X ("[-X]", CR 606.5, D-200); absent for none. */
  readonly loyalty?: number;
  /** Cards of the hand for each point of X ("discard X cards", CR 701.9, D-386); absent for none. */
  readonly discard?: number;
  /** Permanents sacrificed for each point of X ("Sacrifice X creatures", CR 118.3, D-488); absent for none. */
  readonly sacrifice?: number;
  /** Counters removed for each point of X ("Remove X counters from an artifact or creature you control", CR 118.3, 122.1); absent for none. */
  readonly removeCounters?: number;
  /** Cards of the graveyard exiled for each point of X ("Flashback—{3}{U}{R}, Exile X cards from your graveyard", CR 702.34a, 107.3a; or an ability's cost); absent for none. */
  readonly exile?: number;
  /** Energy counters paid for each point of X ("Pay X {E}", CR 107.14, 118.3); absent for none. */
  readonly energy?: number;
  /** Permanents tapped for each point of X ("Tap X untapped creatures you control", CR 107.3a, 118.3, 602.2b); absent for none. */
  readonly tap?: number;
}

export const NO_X: XCost = { mana: 0, life: 0 };

/**
 * The largest X the engine offers. A player could pay more only with more than a thousand mana, or
 * life, to spare; the search below stops here so it always ends.
 */
export const MAX_X = 1000;

/** How many {X} symbols a list of mana symbols has. */
export function xSymbolCount(symbols: readonly string[]): number {
  return symbols.filter((s) => s === 'X').length;
}

/**
 * The mana symbols of a cost with every {X} paid as `x` generic mana for each (CR 107.3a: two {X}
 * make 2X). The generic mana takes the place of the first {X}; with X = 0 the symbols vanish.
 */
export function withX(symbols: readonly string[], x: number): string[] {
  const count = xSymbolCount(symbols);
  if (count === 0) return [...symbols];
  const rest = symbols.filter((s) => s !== 'X');
  return x === 0 ? rest : [String(count * x), ...rest];
}

const NUMERIC = /^[0-9]+$/;

/**
 * CR 118.7a, 601.2f: reduces the generic mana of a cost by `by`, never below zero, leaving the
 * colored mana alone. A cost with no generic mana is not changed. A cost reduced to nothing is {0}:
 * an empty list.
 */
export function reduceGeneric(symbols: readonly string[], by: number): string[] {
  const numeric = symbols.filter((s) => NUMERIC.test(s));
  if (by <= 0 || numeric.length === 0) return [...symbols];
  const generic = numeric.reduce((n, s) => n + Number(s), 0);
  const left = Math.max(0, generic - by);
  const rest = symbols.filter((s) => !NUMERIC.test(s));
  return left > 0 ? [String(left), ...rest] : rest;
}

/** What one point of X costs in an activated ability's cost (CR 602.2b). */
export function abilityXCost(costs: readonly Cost[]): XCost {
  let mana = 0;
  let life = 0;
  let loyalty = 0;
  let sacrifice = 0;
  let discard = 0;
  let removeCounters = 0;
  let energy = 0;
  let tap = 0;
  let exile = 0;
  for (const c of costs) {
    if (c.kind === 'mana') mana += xSymbolCount(c.symbols);
    else if (c.kind === 'payXLife') life += 1;
    else if (c.kind === 'loyalty' && c.change === 'x') loyalty += 1;
    else if (c.kind === 'sacrifice' && c.countX === true) sacrifice += 1;
    else if (c.kind === 'discard' && c.countX === true) discard += 1;
    else if (c.kind === 'removeCounters' && c.countX === true) removeCounters += 1;
    else if (c.kind === 'energy' && c.countX === true) energy += 1;
    else if (c.kind === 'tapPermanents' && c.countX === true) tap += 1;
    else if (c.kind === 'exileFromGraveyard' && c.countX === true) exile += 1;
  }
  return {
    mana,
    life,
    ...(loyalty === 0 ? {} : { loyalty }),
    ...(sacrifice === 0 ? {} : { sacrifice }),
    ...(discard === 0 ? {} : { discard }),
    ...(removeCounters === 0 ? {} : { removeCounters }),
    ...(energy === 0 ? {} : { energy }),
    ...(tap === 0 ? {} : { tap }),
    ...(exile === 0 ? {} : { exile }),
  };
}

/**
 * What one point of X costs for a spell cast as `alternative` (CR 107.3a): the {X} of its mana cost
 * when that is what is paid, and the "pay X life" of its additional costs. A spell cast without
 * paying its mana cost, or by paying a flashback cost, has no {X} to pay: its X is 0 and nothing is
 * announced (CR 107.3b, 107.3g). A spell cast for its miracle cost pays that cost instead, and the {X} in it (once, or as many
 * times as the cost has it) is the X announced (D-274, CR 107.3a: any X in an alternative cost is announced as the spell is cast).
 */
export function spellXCost(
  face: CardFace | null,
  alternative: CastAlternativeKind | undefined,
  /** "Kicker {X}" (CR 702.33a, 107.3a): the spell was kicked, so the {X} of its kicker cost is announced too, whatever way it is cast. */
  kicked = false,
  /**
   * The escape cost something gave the card, when the spell is cast for it (`rules/escape-grant.ts`, CR 702.138a): a cost equal to the mana cost has the {X} of it, which is
   * announced (CR 107.3a).
   */
  grantedEscape: readonly Cost[] | null = null,
  /** A miracle cost of its own that a permanent gave the card ("miracle {0}", CR 702.94a): paid rather than the mana cost, with no {X}. */
  fixedMiracle = false,
  /** A flashback cost an effect named (`gainFlashbackToTarget` with `cost`, CR 702.34a): paid rather than the mana cost, with no {X}. */
  fixedFlashback = false,
): XCost {
  const base = spellXCostOfMana(face, alternative, grantedEscape, fixedMiracle, fixedFlashback);
  const kickerX = kicked ? xSymbolCount(manaSymbolsOf(kickerCostOf(face) ?? [])) : 0;
  return kickerX === 0 ? base : { ...base, mana: base.mana + kickerX };
}

function spellXCostOfMana(
  face: CardFace | null,
  alternative: CastAlternativeKind | undefined,
  grantedEscape: readonly Cost[] | null,
  fixedMiracle: boolean,
  fixedFlashback: boolean,
): XCost {
  if (face === null) return NO_X;
  const life = (face.additionalCosts ?? []).filter((c) => c.kind === 'payXLife').length;
  // D-386 (CR 107.3a): "discard X cards" is an additional cost, announced like "pay X life" and paid whatever way the spell is cast.
  const discard = (face.additionalCosts ?? []).filter((c) => c.kind === 'discardX').length;
  const sacrifice = (face.additionalCosts ?? []).filter(
    (c) => c.kind === 'sacrifice' && c.countX === true,
  ).length;
  // CR 107.3a, 601.2b: "exile X cards from your graveyard" as an additional cost (Skeletal Scrying).
  const exile = (face.additionalCosts ?? []).filter(
    (c) => c.kind === 'exileFromGraveyard' && c.countX === true,
  ).length;
  const extra = {
    ...(discard > 0 ? { discard } : {}),
    ...(sacrifice > 0 ? { sacrifice } : {}),
    ...(exile > 0 ? { exile } : {}),
  };
  if (alternative === 'miracle') {
    const printedMiracle = namedAlternativeCostOf(face, 'miracle');
    return {
      // A miracle a permanent gave the card (`grantKeywordFromManaCost`) costs the mana cost reduced: the {X} of the mana cost is the one announced.
      mana: fixedMiracle
        ? 0
        : printedMiracle === null
          ? xSymbolCount(face.manaCost ?? [])
          : xSymbolCount(manaSymbolsOf(printedMiracle)),
      life,
      ...extra,
    };
  }
  // CR 702.138a, 107.3a: an escape cost equal to the mana cost (a permanent gave the card escape) has the {X} of it.
  if (alternative === 'escape' && grantedEscape !== null) {
    const granted = xSymbolCount(manaSymbolsOf(grantedEscape));
    if (granted > 0) return { mana: granted, life, ...extra };
  }
  // CR 702.180a, 107.3a: the {X} of a harmonize cost is the X announced, as for a miracle cost.
  if (alternative === 'madness') {
    // CR 702.35a, 107.3a (Avacyn's Judgment, "Madness {X}{R}"): the {X} of a madness cost is announced as the card is cast from exile.
    return {
      mana: xSymbolCount(manaSymbolsOf(madnessCostOfFace(face) ?? [])),
      life,
      ...extra,
    };
  }
  // CR 702.96a, 107.3a (Street Spasm, "Overload {X}{X}{R}{R}"): the {X} of an overload cost is announced as the spell is cast, and paid as often as the cost has it.
  if (alternative === 'overload') {
    const overloadX = xSymbolCount(manaSymbolsOf(namedAlternativeCostOf(face, 'overload') ?? []));
    if (overloadX > 0) return { mana: overloadX, life, ...extra };
  }
  if (alternative === 'harmonize') {
    return {
      mana: xSymbolCount(manaSymbolsOf(namedAlternativeCostOf(face, 'harmonize') ?? [])),
      life,
      ...extra,
    };
  }
  const printed = xSymbolCount(face.manaCost ?? []);
  // CR 702.34a, 107.3a: "Flashback—{3}{U}{R}, Exile X cards from your graveyard": the cost has an X of its own, the X announced as the spell is cast (the {X} of the mana cost is not paid).
  if (
    alternative === 'flashback' &&
    (flashbackCostOf(face) ?? []).some((c) => c.kind === 'exileFromGraveyard' && c.countX === true)
  ) {
    return { mana: 0, life, ...extra, exile: 1 + exile };
  }
  // CR 702.34a, 107.3a (Devil's Play, "Flashback {X}{R}{R}{R}"): a printed flashback cost with an {X} of its own: that X is announced and paid (the {X} of the mana cost is not).
  if (alternative === 'flashback') {
    const flashbackX = xSymbolCount(manaSymbolsOf(flashbackCostOf(face) ?? []));
    if (flashbackX > 0) return { mana: flashbackX, life, ...extra };
  }
  // CR 702.34a, 107.3a: a flashback cost equal to the mana cost (a card given flashback, not one that prints it) has the {X} of the mana cost, which is announced as for any cast.
  if (fixedFlashback && flashbackCostOf(face) === null) return NO_X;
  const flashbackOfManaCost = alternative === 'flashback' && flashbackCostOf(face) === null;
  if (flashbackOfManaCost) return { mana: printed, life, ...extra };
  // CR 702.152a, 107.3a: a blitz cost equal to the mana cost (a card given blitz, not one that prints it) has the {X} of the mana cost, which is announced as for any cast.
  if (alternative === 'blitz' && namedAlternativeCostOf(face, 'blitz') === null) {
    return { mana: printed, life, ...extra };
  }
  // D-667 (CR 702.81a): a retrace cast pays the mana cost, so an {X} in it is announced as for any cast.
  if (
    alternative !== undefined &&
    alternative !== 'retrace' &&
    alternative !== 'jumpStart' &&
    // `nextSpellPayLife`: the mana cost is still the spell's, so its {X} is announced and counts toward the life paid (CR 202.3e).
    alternative !== 'lifeForMana' &&
    printed > 0
  )
    return NO_X;
  return { mana: printed, life, ...extra };
}

/** Whether announcing X means anything: the cost has an {X} or a "pay X life". */
export function hasX(cost: XCost): boolean {
  return (
    cost.mana +
      cost.life +
      (cost.loyalty ?? 0) +
      (cost.discard ?? 0) +
      (cost.sacrifice ?? 0) +
      (cost.removeCounters ?? 0) +
      (cost.exile ?? 0) +
      (cost.energy ?? 0) +
      (cost.tap ?? 0) >
    0
  );
}

/**
 * The largest X for which `canPay(X)` holds, given that it holds for 0 and that paying more X is
 * never easier than paying less (the cost only grows with X). Doubles until X cannot be paid, then
 * narrows down, so a player with many mana sources costs a few checks, not one per point. Never more
 * than `MAX_X`.
 */
export function largestPayableX(canPay: (x: number) => boolean): number {
  let paid = 0;
  let failed = 1;
  while (failed <= MAX_X && canPay(failed)) {
    paid = failed;
    failed *= 2;
  }
  failed = Math.min(failed, MAX_X + 1);
  while (failed - paid > 1) {
    const mid = Math.floor((paid + failed) / 2);
    if (canPay(mid)) paid = mid;
    else failed = mid;
  }
  return paid;
}

/**
 * CR 107.3f, 608.2c: whether an ability's effect pays any amount and reads it as X afterwards (`payAnyAmount` with `ifPaid`): the X of such an ability is the number paid, set as
 * the payment is made, with no {X} in its cost to announce.
 */
export function definesXByPayment(ability: object): boolean {
  return (
    JSON.stringify(ability).includes('"kind":"payAnyAmount"') &&
    JSON.stringify(ability).includes('"ifPaid"')
  );
}
