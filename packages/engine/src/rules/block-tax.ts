/**
 * "As long as this creature is attacking, creatures can't block unless their controller pays {1} for each of those creatures" (CR 509.1b,
 * 509.1d, D-149): what blocking costs, and whether the defending player can pay it. The `blockTax` static ability is read from the derived
 * abilities of the battlefield permanents (CR 604.1), so a permanent that lost its abilities taxes nothing; with `whileAttacking` the permanent
 * must be a creature declared as an attacker and still in combat (CR 506.4).
 *
 * - Whose block: every creature declared as a blocker costs the whole tax to its controller (CR 509.1d: the total cost to block is locked in
 *   once the blockers are chosen). Several taxes add up.
 * - Paying: blocking does not tap the creature, so the cost is planned on the state as it is (a blocker may tap for mana to pay it, as a
 *   tapped blocker still blocks). `payableBlockTax` plans it with the same planner as every other mana payment.
 * - Some creatures (`creatures`, "Enchanted creature can't attack or block unless its controller pays {3}"): only a blocker the filter matches pays that tax (read for the controller
 *   of the ability as "you", with the permanent that has it as the source); the cost of a declaration is the sum of what each of its blockers pays (CR 509.1d).
 * - A requirement (CR 509.1c): a player is not required to pay a cost to block, so the requirements are those a declaration of the creatures that block for free could obey
 *   (`validateBlocks`): while every blocker pays, no "must block" or "must be blocked" requirement binds the declaration.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { getObject } from '../state/ops';
import type { GameState } from '../state/types';
import { manaSymbolsOf } from './alt-costs';
import { controllerOf } from './control';
import { derive } from './derive';
import { planFor } from './mana-engine';
import { matchesFilter } from './select';

interface Tax {
  readonly source: ObjectId | null;
  readonly symbols: readonly string[];
  /** Only the blockers this filter matches pay, read for `controller` as "you" with `source` as the source. Absent: every blocker. */
  readonly creatures?: ObjectFilter;
  readonly controller?: SeatId;
}

/** Whether the permanent is a creature declared as an attacker that is still on the battlefield and in combat (CR 506.4). */
function isAttacking(state: GameState, id: ObjectId): boolean {
  return (
    state.objects[id]?.zone === 'battlefield' &&
    (state.combat?.attackers ?? []).some((a) => a.object === id)
  );
}

/** Every `blockTax` ability in force on the battlefield, in battlefield order. */
function taxesOnBoard(state: GameState): Tax[] {
  const out: Tax[] = [];
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    for (const a of derive(state, obj).abilities) {
      if (a.kind !== 'static' || a.static.kind !== 'blockTax') continue;
      if (a.static.whileAttacking === true && !isAttacking(state, id)) continue;
      out.push({
        source: id,
        symbols: manaSymbolsOf(a.static.cost),
        ...(a.static.creatures === undefined
          ? {}
          : { creatures: a.static.creatures, controller: controllerOf(state, obj) }),
      });
    }
  }
  // "This turn, creatures can't block unless their controller pays {X} ..." (CR 611.2c): a resolved effect, in force whatever becomes of its source.
  for (const ce of state.continuousEffects) {
    if (ce.change.kind === 'blockTaxAll')
      out.push({ source: ce.change.source, symbols: ce.change.symbols });
  }
  return out;
}

/** Whether `tax` covers `blocker` blocking: every blocker, or one its filter matches. */
function coversBlocker(state: GameState, tax: Tax, blocker: ObjectId): boolean {
  if (tax.creatures === undefined) return true;
  const obj = state.objects[blocker];
  if (obj === undefined || tax.controller === undefined) return false;
  const ctx = { controller: tax.controller, source: tax.source };
  return matchesFilter(state, obj, { ...tax.creatures, zone: 'battlefield' }, ctx);
}

/** The taxes on the board, for the reads below that look at several blockers. */
export interface BlockTaxes {
  /** Whether some tax is in force. */
  readonly any: boolean;
  /** What `blocker` costs to block (CR 509.1d): the symbols of every tax that covers it (empty: free). */
  costOf(blocker: ObjectId): string[];
  /** The first permanent that taxes one of `blockers`, or null. */
  sourceOf(blockers: readonly ObjectId[]): ObjectId | null;
}

export function blockTaxes(state: GameState): BlockTaxes {
  const taxes = taxesOnBoard(state);
  return {
    any: taxes.length > 0,
    costOf: (blocker) =>
      taxes.filter((t) => coversBlocker(state, t, blocker)).flatMap((t) => [...t.symbols]),
    sourceOf: (blockers) => {
      const found = taxes.find(
        (t) => t.symbols.length > 0 && blockers.some((b) => coversBlocker(state, t, b)),
      );
      return found === undefined ? null : (found.source ?? blockers[0] ?? null);
    },
  };
}

/** The total cost of declaring `blockers` (CR 509.1d): the tax of each, in their order. */
export function blockTaxSymbols(state: GameState, blockers: readonly ObjectId[]): string[] {
  const taxes = blockTaxes(state);
  return blockers.flatMap((b) => taxes.costOf(b));
}

/** Whether `seat` can pay for `blockers` blocking. A declaration with no tax is always payable. */
export function payableBlockTax(
  state: GameState,
  seat: SeatId,
  blockers: readonly ObjectId[],
): boolean {
  const symbols = blockTaxSymbols(state, blockers);
  if (symbols.length === 0) return true;
  return planFor(state, seat, symbols, { ability: true }) !== null;
}

/** What blocking costs for the decision (`DeclareBlockersDecision.blockCost`); null when no candidate pays anything. */
export function blockCostFor(
  state: GameState,
  seat: SeatId,
  candidates: readonly ObjectId[],
): {
  readonly cost: readonly string[];
  readonly affordable: number;
  readonly source: ObjectId;
  readonly blockers?: readonly ObjectId[];
} | null {
  const taxes = blockTaxes(state);
  if (!taxes.any) return null;
  const paying = candidates.filter((c) => taxes.costOf(c).length > 0);
  const source = taxes.sourceOf(paying);
  if (source === null) return null;
  // The dearest first: a declaration of that many paying blockers is payable whichever they are (a floor when the costs differ).
  const costs = paying.map((c) => taxes.costOf(c)).sort((a, b) => b.length - a.length);
  let affordable = 0;
  while (affordable < costs.length) {
    const symbols = costs.slice(0, affordable + 1).flat();
    if (planFor(state, seat, symbols, { ability: true }) === null) break;
    affordable += 1;
  }
  return {
    cost: costs[0] ?? [],
    affordable,
    source,
    ...(paying.length === candidates.length ? {} : { blockers: paying }),
  };
}
