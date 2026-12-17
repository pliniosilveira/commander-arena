/**
 * The replacement effects of one draw and their order (CR 616.1, 614.5): dredge (`rules/dredge.ts`) and a permanent that reveals cards (Abundance, `rules/draw-reveal.ts`), both
 * optional ("you may instead"), a `skipDraw` (D-332), the `drawRedirect` of each opponent's Notion Thief (CR 614.11) and the `drawInstead` effects ("draw two cards instead").
 *
 * The player who would draw, whoever controls the permanents (CR 616.1: "the affected player"), gets one list of them (`chooseOption` of purpose `'replacement'` with
 * `replacement.draw`, D-191's decision): they put the rows in the order to apply, switch off the optional ones they do not want, and the answer is the plan, `plan:` and the keys of
 * the rows applied in order. The first row of the plan replaces the draw: dredge and Abundance, a skip and a redirection end the event (the rows below are not reached: the draw
 * they would replace no longer happens, CR 614.5), "draw N instead" makes N draws, new events that are checked again for the rows that did not replace them (CR 616.1, 614.5), with
 * a question of their own when the order can change the result. The list is asked only when it can: two or more rows with an optional one among them (the switch is a choice), or
 * two or more rows that are not optional that lead to different draws (two Notion Thieves of one controller are one choice; "draw two instead" next to a `skipDraw`, which skips each
 * of its draws as well, is the same as the skip). A single optional row is the plain question "use it?" (`optionalDrawQuestion`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { DrawReplacementChoice, NewDecision } from '../state/decisions';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { drawExileBy, drawExileTargets } from './draw-exile';
import { drawRedirectsOf, drawReplacementOf, drawSplitsOf } from './draw-replace';
import { optionalDrawQuestion, optionalDrawReplacements } from './draw-reveal';
import { drawSkippedBy } from './draw-skip';
import { sourceInfo } from './source-info';

/** One replacement of a draw, and what the draw becomes if it is applied. */
export interface DrawRow {
  /** `dredge:<id>`, `drawReveal:<id>`, `drawSkip:<id>`, `drawRedirect:<id>`, `drawSplit:<id>` or `drawInstead:<id>` (the first permanent of the group). */
  readonly key: string;
  readonly kind: DrawReplacementChoice['kind'];
  readonly optional: boolean;
  /** The permanents or the card whose effects it is: one, or all the `drawInstead` ones. */
  readonly sources: readonly ObjectId[];
  /** Who draws in the end, how many cards, and whether the event ends. */
  readonly by: SeatId;
  readonly draws: number;
  readonly ends: boolean;
  /** For `drawSplit`: the controller of the permanent, who draws a card as well (two controllers are two different results). */
  readonly also?: SeatId;
  /** For `drawExile` (Shared Fate): the opponent whose library the top card is exiled from. */
  readonly from?: SeatId;
  /** For `drawInstead`: the draws made in place of the draw (`draws` unless a `skipDraw` skips each of them). For `dredge`: the cards milled. */
  readonly count?: number;
}

const controllerOfSource = (state: GameState, id: ObjectId): SeatId | undefined => {
  const obj = state.objects[id];
  return obj === undefined ? undefined : controllerOf(state, obj);
};

/** The plan of an answer: the keys of the rows applied, in order. */
const PLAN = 'plan:';

/** What the draw leaves `seat` with, as a number to compare rows by: more cards is better, drawing more than the library holds loses the game (CR 704.5b), what others draw is nothing. */
function worth(row: DrawRow, seat: SeatId, library: number): number {
  if (row.by !== seat) return 0;
  return row.draws > library ? -1000 : row.draws;
}

/**
 * The rows of the draw `seat` is about to make, in the default order: the optional ones the engine lists (dredge cards, then permanents that reveal), then the others, the one
 * that leaves the player the most cards first and none that loses the game before one that does (the order the agents choose). `used` are the permanents whose redirection already
 * replaced the draw this one stands for; `insteadDone` is set for the draws a "draw N instead" made; `after` skips the optional ones up to that card (declined already); `multi` is set
 * when the draw is the first of an instruction that draws two or more cards (the event the `drawSplit` of Alms Collector replaces).
 */
export function drawRows(
  state: GameState,
  seat: SeatId,
  used: readonly ObjectId[],
  insteadDone: boolean,
  after?: ObjectId,
  multi = false,
): DrawRow[] {
  const library = getSeat(state, seat).library.length;
  const optional: DrawRow[] = [];
  const all = optionalDrawReplacements(state, seat);
  const start = after === undefined ? 0 : all.findIndex((c) => c.card === after) + 1;
  for (const c of all.slice(start)) {
    optional.push({
      key: `${c.kind === 'dredge' ? 'dredge' : 'drawReveal'}:${c.card}`,
      kind: c.kind === 'dredge' ? 'dredge' : 'drawReveal',
      optional: true,
      sources: [c.card],
      by: seat,
      // Nothing is drawn: a card goes into the hand (or, with an empty library, nothing happens and nothing is lost).
      draws: 0,
      ends: true,
      ...(c.kind === 'dredge' ? { count: c.count } : {}),
    });
  }
  const mandatory: DrawRow[] = [];
  const skip = drawSkippedBy(state, seat);
  if (skip !== null) {
    mandatory.push({
      key: `drawSkip:${skip}`,
      kind: 'drawSkip',
      optional: false,
      sources: [skip],
      by: seat,
      draws: 0,
      ends: true,
    });
  }
  // CR 614.1a, 614.11, 406.3 (Shared Fate): the draw is replaced by exiling the top card of an opponent's library face down; one row for each opponent the player may choose.
  const exiler = drawExileBy(state, seat);
  if (exiler !== null) {
    for (const from of drawExileTargets(state, seat)) {
      mandatory.push({
        key: `drawExile:${exiler}:${from}`,
        kind: 'drawExile',
        optional: false,
        sources: [exiler],
        by: seat,
        draws: 0,
        ends: true,
        from,
      });
    }
  }
  for (const r of drawRedirectsOf(state, seat, used)) {
    mandatory.push({
      key: `drawRedirect:${r.source}`,
      kind: 'drawRedirect',
      optional: false,
      sources: [r.source],
      by: r.controller,
      draws: 1,
      ends: true,
    });
  }
  // CR 614.1a, 121.2 (Alms Collector): the opponent's draw of two or more cards becomes one card for its controller and one for the player: that player is left with one card.
  if (multi && !insteadDone) {
    for (const source of drawSplitsOf(state, seat)) {
      mandatory.push({
        key: `drawSplit:${source}`,
        kind: 'drawSplit',
        optional: false,
        sources: [source],
        by: seat,
        draws: 1,
        ends: true,
        ...(controllerOfSource(state, source) === undefined
          ? {}
          : { also: controllerOfSource(state, source) as SeatId }),
      });
    }
  }
  const replaced = insteadDone ? null : drawReplacementOf(state, seat);
  const first = replaced?.sources[0];
  if (replaced !== null && first !== undefined && replaced.count !== 1) {
    mandatory.push({
      key: `drawInstead:${first}`,
      kind: 'drawInstead',
      optional: false,
      sources: replaced.sources,
      by: seat,
      count: replaced.count,
      // The draws made in its place meet the `skipDraw` that applies now again.
      draws: skip === null ? replaced.count : 0,
      ends: false,
    });
  }
  // Two rows that lead to the same draw are one choice: the first is kept (nothing drawn is the same result whoever would have drawn it).
  const seen = new Set<string>();
  const distinct = mandatory.filter((r) => {
    // The libraries to exile from are different results, whatever is drawn.
    if (r.kind === 'drawExile') return true;
    const outcome = r.draws === 0 ? 'none' : `${r.by}:${r.draws}:${r.ends}:${r.also ?? ''}`;
    if (seen.has(outcome)) return false;
    seen.add(outcome);
    return true;
  });
  const sorted = distinct
    .map((row, i) => ({ row, i }))
    .sort((a, b) => worth(b.row, seat, library) - worth(a.row, seat, library) || a.i - b.i)
    .map((e) => e.row);
  return [...optional, ...sorted];
}

/** Whether the player is asked for the list (see the head of the file): two or more rows with an optional one among them, or two or more that are not optional. */
export function drawListAsked(rows: readonly DrawRow[]): boolean {
  return rows.length >= 2;
}

/**
 * The question for the draw of `seat` (null when none is needed): the list when it is asked, "use it?" for a lone optional row (`optionalDrawQuestion`), nothing when a single
 * row that is not optional applies or none does.
 */
export function drawQuestion(
  state: GameState,
  seat: SeatId,
  rows: readonly DrawRow[],
): NewDecision | null {
  if (rows.length === 0) return null;
  if (rows.length >= 2) return drawListQuestion(state, seat, rows);
  const only = rows[0];
  if (only?.optional !== true) return null;
  const source = only.sources[0];
  const candidate = optionalDrawReplacements(state, seat).find((c) => c.card === source);
  return candidate === undefined ? null : optionalDrawQuestion(state, seat, candidate);
}

const planOf = (keys: readonly string[]): string => `${PLAN}${keys.join(',')}`;

/** The words of the row for the question. */
function textOf(row: DrawRow): string {
  switch (row.kind) {
    case 'dredge':
      return `Dredge ${row.count ?? 0}: mill ${row.count ?? 0} cards and return it to your hand`;
    case 'drawReveal':
      return 'Choose land or nonland and reveal cards until one is revealed; put it into your hand and the rest on the bottom';
    case 'drawSkip':
      return 'Skip that draw';
    case 'drawRedirect':
      return 'Skip that draw; its controller draws a card instead';
    case 'drawSplit':
      return 'Instead, its controller and you each draw a card';
    case 'drawExile':
      return `Instead, exile the top card of seat ${(row.from ?? 0) + 1}'s library face down`;
    default:
      return row.draws === 0
        ? 'Draw more cards instead'
        : `Draw ${row.count ?? row.draws} cards instead`;
  }
}

/** The list for the draw of `seat` (CR 616.1): one choice for each row, in the default order, with the plans of the default order and of each row going first as the options. */
function drawListQuestion(state: GameState, seat: SeatId, rows: readonly DrawRow[]): NewDecision {
  const choices: DrawReplacementChoice[] = rows.map((row) => {
    const source = row.sources[0];
    return {
      kind: row.kind,
      option: row.key,
      text: textOf(row),
      optional: row.optional,
      ...(source === undefined ? {} : { object: source }),
      objectName: source === undefined ? '' : (sourceInfo(state, source)?.name ?? ''),
      ...(row.kind === 'dredge' && row.count !== undefined ? { count: row.count } : {}),
      outcome: { by: row.by, draws: row.draws, ends: row.ends },
    };
  });
  const keys = rows.map((r) => r.key);
  const options = [planOf(keys)];
  for (const row of rows.slice(1)) {
    options.push(planOf([row.key, ...keys.filter((k) => k !== row.key)]));
  }
  // With nothing that must be applied, using none of the optional rows is an answer too: the card is drawn.
  if (rows.every((r) => r.optional)) options.push(planOf([]));
  const lead = rows[0]?.sources[0];
  const info = lead === undefined ? null : sourceInfo(state, lead);
  return {
    kind: 'chooseOption',
    seat,
    purpose: 'replacement',
    options,
    source: lead as ObjectId,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    replacement: { draw: { seat, library: getSeat(state, seat).library.length }, choices },
  };
}

/**
 * The plan of an answer to the list: the keys of the rows applied, in order. Null when `option` is not a plan, names a row that is not in the list or twice, or leaves out a row
 * that is not optional (a replacement that is not optional cannot be switched off).
 */
export function parseDrawPlan(
  option: string,
  choices: readonly DrawReplacementChoice[],
): readonly string[] | null {
  if (!option.startsWith(PLAN)) return null;
  const body = option.slice(PLAN.length);
  const keys = body === '' ? [] : body.split(',');
  const known = new Map(choices.map((c) => [c.option, c] as const));
  if (new Set(keys).size !== keys.length || keys.some((k) => !known.has(k))) return null;
  if (choices.some((c) => !c.optional && !keys.includes(c.option))) return null;
  return keys;
}
