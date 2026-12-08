/**
 * The summary an outside planner reads (issue 624): built from the deciding seat's `GameView` only, never the
 * real state (SPEC 9, A31). It holds what that seat may know: the board, its own hand, every public zone, life,
 * mana, the stack and combat, the commanders, the legal plays of the pending decision, and the opponents' initial
 * decklists the host hands the agent (A31: the AI may know them). Every object carries the id a plan must use.
 * Plain JSON: it crosses the Worker boundary; the web app writes it as compact lines for the model
 * (`apps/web/src/game/claude/board-text.ts`).
 */
import type {
  GameView,
  ObjectView,
  PendingDecision,
  PriorityOption,
  SeatId,
} from '@commander-arena/engine';
import { ownUnits } from './heuristic-mana';
import type { PlanOpponent } from './plan-opponents';

export interface SummaryObject {
  readonly id: string;
  readonly name: string;
  readonly controller: number;
  readonly types: string;
  /** The printed mana cost. */
  readonly cost: string | null;
  /**
   * For a card in a hand or a command zone: what casting it costs now when that differs from `cost` (commander tax,
   * cost reductions: the engine's `castCost`). The game of issue 773: a commander shown at its printed "2UB" was
   * planned twice although the tax made it cost six.
   */
  readonly castNow?: string;
  /** Life a commander's tax is paid with instead of mana, if cast now. */
  readonly castNowLife?: number;
  readonly pt: string | null;
  readonly tapped?: true;
  readonly sick?: true;
  readonly commander?: true;
  readonly token?: true;
  readonly counters?: Readonly<Record<string, number>>;
  readonly damage?: number;
  readonly keywords?: readonly string[];
  /** The rules text as the engine has it; absent for a vanilla card. */
  readonly text?: string;
  /** The engine does not understand this card: its text does nothing (the honesty rule). */
  readonly unsupported?: true;
}

export interface SummarySeat {
  readonly seat: number;
  readonly you: boolean;
  readonly life: number;
  readonly poison: number;
  readonly handCount: number;
  readonly libraryCount: number;
  readonly lost: boolean;
  readonly manaInPool: number;
  readonly landsPlayedThisTurn: number;
  readonly landPlaysAllowed: number;
}

export interface SummaryStackItem {
  readonly id: string;
  readonly name: string;
  readonly controller: number;
  readonly ability: boolean;
  readonly text: string;
  readonly targets: readonly string[];
}

export interface PlanSummary {
  readonly you: number;
  readonly turn: number;
  readonly activeSeat: number;
  readonly step: string;
  readonly seats: readonly SummarySeat[];
  readonly battlefield: readonly SummaryObject[];
  readonly yourHand: readonly SummaryObject[];
  readonly commandZone: readonly SummaryObject[];
  readonly graveyards: readonly {
    readonly seat: number;
    readonly cards: readonly { id: string; name: string }[];
  }[];
  readonly exile: readonly { id: string; name: string; owner: number }[];
  readonly stack: readonly SummaryStackItem[];
  readonly combat: readonly { attacker: string; target: string; blockedBy: readonly string[] }[];
  readonly commanderDamage: Readonly<Record<string, number>>;
  /**
   * The mana the seat can make now from its untapped permanents, one entry a unit: "G", "G/W" for either, "any"
   * (`ownUnits`, the count the HeuristicAgent pays with). The owner's Claude game: the planner planned a spell
   * with too few untapped lands, and the replan was the dearest call of the game.
   */
  readonly manaNow: readonly string[];
  /** The legal plays of the decision pending now, one line each, with the ids a plan uses. */
  readonly legalNow: readonly string[];
  /** The opponents' initial decklists (A31), card names with counts. */
  readonly decklists: readonly { readonly seat: number; readonly cards: readonly string[] }[];
  /**
   * The opponents' deck profiles (`plan-opponents.ts`): archetype, how each wins, its answers and its biggest
   * threats, read from the decklists alone. Absent when the host gave none.
   */
  readonly opponents?: readonly PlanOpponent[];
}

/** An opponent's initial decklist, as the host knows it: one entry per card name. */
export interface KnownDecklist {
  readonly seat: SeatId;
  readonly cards: readonly { readonly name: string; readonly count: number }[];
}

const MAX_TEXT = 600;

function short(text: string): string {
  return text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1)}…`;
}

/**
 * A cost in mana symbols as one string, the generic part added up first: the engine lists commander tax as extra
 * "2" symbols after the printed cost (W, 2, 2), which joined as they come would read as "W22".
 */
function costText(symbols: readonly string[]): string {
  let generic = 0;
  let numbers = false;
  const rest: string[] = [];
  for (const s of symbols) {
    if (/^\d+$/.test(s)) {
      generic += Number(s);
      numbers = true;
    } else rest.push(s);
  }
  return `${numbers && (generic > 0 || rest.length === 0) ? generic : ''}${rest.join('')}`;
}

/** One object as the summary gives it (also the mulligan request's hand, `plan-mulligan.ts`). */
export function summarizeObject(o: ObjectView): SummaryObject {
  const counters = Object.keys(o.counters).length > 0 ? o.counters : null;
  const cost = o.manaCost === null ? null : o.manaCost.join('');
  const castNow = o.castCost === undefined ? undefined : costText(o.castCost);
  const printed = o.manaCost === null ? null : costText(o.manaCost);
  return {
    id: o.id,
    name: o.name,
    controller: o.controller,
    types: [
      ...o.supertypes,
      ...o.types,
      ...(o.subtypes.length > 0 ? ['-', ...o.subtypes] : []),
    ].join(' '),
    cost,
    ...(castNow === undefined || castNow === printed ? {} : { castNow }),
    ...(o.castCostLife === undefined || o.castCostLife === 0
      ? {}
      : { castNowLife: o.castCostLife }),
    pt: o.power === null || o.toughness === null ? null : `${o.power}/${o.toughness}`,
    ...(o.tapped ? { tapped: true as const } : {}),
    ...(o.summoningSick ? { sick: true as const } : {}),
    ...(o.isCommander ? { commander: true as const } : {}),
    ...(o.isToken ? { token: true as const } : {}),
    ...(counters === null ? {} : { counters }),
    ...(o.damage > 0 ? { damage: o.damage } : {}),
    ...(o.keywords.length > 0 ? { keywords: o.keywords } : {}),
    ...(o.oracleText === '' ? {} : { text: short(o.oracleText) }),
    ...(o.support === 'unsupported' ? { unsupported: true as const } : {}),
  };
}

function nameOf(view: GameView, id: string): string {
  const all = [
    ...view.battlefield,
    ...view.stack,
    ...view.exile,
    ...view.seats.flatMap((s) => [...(s.hand ?? []), ...s.graveyard, ...s.command]),
  ];
  return all.find((o) => o.id === id)?.name ?? 'an object';
}

/** One line for a priority option: what a plan step that wants it says. */
export function optionLine(view: GameView, o: PriorityOption): string | null {
  switch (o.kind) {
    case 'playLand':
      return `playLand ${o.object} (${nameOf(view, o.object)})`;
    case 'castSpell':
      return `cast ${o.object} (${nameOf(view, o.object)})${o.alternative === undefined ? '' : ` [${o.alternative}]`}`;
    case 'activate':
      return `activate ${o.object} ability ${o.abilityIndex} (${nameOf(view, o.object)})`;
    default:
      return null;
  }
}

function legalLines(view: GameView, decision: PendingDecision | null): string[] {
  if (decision === null) return [];
  if (decision.kind === 'priority') {
    const lines = decision.options.map((o) => optionLine(view, o)).filter((l) => l !== null);
    return [...new Set(lines)];
  }
  if (decision.kind === 'declareAttackers') {
    return decision.candidates.map((c) => `attacker ${c.attacker} (${nameOf(view, c.attacker)})`);
  }
  if (decision.kind === 'declareBlockers') {
    return decision.candidates.map(
      (c) => `blocker ${c.blocker} (${nameOf(view, c.blocker)}) can block ${c.canBlock.join(', ')}`,
    );
  }
  return [`answer a ${decision.kind} decision`];
}

function targetText(t: { kind: 'object'; id: string } | { kind: 'player'; seat: number }): string {
  return t.kind === 'object' ? t.id : `player ${t.seat}`;
}

/**
 * The summary of `view` for its viewer, with the pending decision's legal plays, the known decklists and, when
 * given, the opponents' deck profiles.
 */
export function summarize(
  view: GameView,
  decision: PendingDecision | null,
  decklists: readonly KnownDecklist[] = [],
  opponents?: readonly PlanOpponent[],
): PlanSummary {
  const me = view.viewer;
  const mine = view.seats.find((s) => s.id === me);
  return {
    you: me,
    turn: view.turn,
    activeSeat: view.activeSeat,
    step: view.step,
    seats: view.seats.map((s) => ({
      seat: s.id,
      you: s.id === me,
      life: s.life,
      poison: s.poison,
      handCount: s.handCount,
      libraryCount: s.libraryCount,
      lost: s.hasLost,
      manaInPool: s.manaPool.length,
      landsPlayedThisTurn: s.landsPlayedThisTurn,
      landPlaysAllowed: s.landPlaysAllowed,
    })),
    battlefield: view.battlefield.map(summarizeObject),
    yourHand: (mine?.hand ?? []).map(summarizeObject),
    commandZone: view.seats.flatMap((s) => s.command.map(summarizeObject)),
    graveyards: view.seats.map((s) => ({
      seat: s.id,
      cards: s.graveyard.map((o) => ({ id: o.id, name: o.name })),
    })),
    exile: view.exile.map((o) => ({ id: o.id, name: o.name, owner: o.owner })),
    stack: view.stack.map((o) => ({
      id: o.id,
      name: o.name,
      controller: o.controller,
      ability: o.abilitySource !== undefined,
      text: short(o.oracleText),
      targets: o.targets.map(targetText),
    })),
    combat: (view.combat?.attackers ?? []).map((a) => ({
      attacker: a.object,
      target: a.target.kind === 'player' ? `player ${a.target.seat}` : a.target.object,
      blockedBy: a.blockedBy,
    })),
    commanderDamage: view.commanderDamage,
    manaNow: ownUnits(view).map((u) => (u.length >= 5 ? 'any' : u.join('/'))),
    legalNow: legalLines(view, decision),
    decklists: decklists
      .filter((d) => d.seat !== me)
      .map((d) => ({ seat: d.seat, cards: d.cards.map((c) => `${c.count} ${c.name}`) })),
    ...(opponents === undefined ? {} : { opponents }),
  };
}

/** Every object id the summary names: a plan may refer to these and nothing else. */
export function summaryIds(summary: PlanSummary): ReadonlySet<string> {
  return new Set([
    ...summary.battlefield.map((o) => o.id),
    ...summary.yourHand.map((o) => o.id),
    ...summary.commandZone.map((o) => o.id),
    ...summary.graveyards.flatMap((g) => g.cards.map((c) => c.id)),
    ...summary.exile.map((o) => o.id),
    ...summary.stack.map((o) => o.id),
  ]);
}
