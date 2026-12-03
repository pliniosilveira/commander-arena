/**
 * The list of the replacement effects of one draw (CR 616.1, `replacement.draw` of a `chooseOption` decision of purpose `replacement`) as pure models, no DOM: the rows in the order the
 * player has put them, the switch of an optional row, the rows that are not reached, and the answer (`plan:` and the keys of the rows applied, in order).
 */
import type { ChooseOptionDecision } from '@commander-arena/engine';

type Question = NonNullable<ChooseOptionDecision['replacement']>;
export type DrawQuestion = Extract<Question, { draw: object }>;
export type DrawRowChoice = DrawQuestion['choices'][number];

/** The question of a decision when it is the list of the replacements of a draw, else null. */
export function drawQuestionOf(d: Pick<ChooseOptionDecision, 'replacement'>): DrawQuestion | null {
  const q = d.replacement;
  return q !== undefined && 'draw' in q ? q : null;
}

/** What the dialog shows for one row. */
export interface DrawRowView {
  readonly option: string;
  /** "Open Hand: Choose land or nonland ..." (the permanent and what its effect does). */
  readonly label: string;
  /** "Then: you draw 2 cards" / "Then: no card is drawn". */
  readonly detail: string;
  readonly optional: boolean;
  readonly enabled: boolean;
  /** An optional row that is switched off: grayed out, it will not be applied. */
  readonly off: boolean;
  /** A row below an enabled row that replaces the draw with something that is not a draw: the draw it would replace no longer happens. */
  readonly notReached: boolean;
}

/** "Then: you draw 2 cards", "Then: Player 2 draws a card" or "Then: no card is drawn": what the draw becomes if the effect is applied (CR 616.1). */
export function drawThen(
  outcome: { readonly by: number; readonly draws: number; readonly ends?: boolean },
  seat: number,
): string {
  if (outcome.draws === 0) return 'Then: no card is drawn';
  const mine = outcome.by === seat;
  const cards = outcome.draws === 1 ? 'a card' : `${outcome.draws} cards`;
  return `Then: ${mine ? 'you draw' : `Player ${outcome.by + 1} draws`} ${cards}`;
}

/** The rows in `order`, with the switches of `enabled` (the options of the optional rows that are on) and the rows that are not reached. */
export function drawRowViews(
  question: DrawQuestion,
  order: readonly string[],
  enabled: ReadonlySet<string>,
): DrawRowView[] {
  let ended = false;
  const views: DrawRowView[] = [];
  for (const option of order) {
    const row = question.choices.find((c) => c.option === option);
    if (row === undefined) continue;
    const on = !row.optional || enabled.has(option);
    const notReached = ended;
    if (on && !ended && row.outcome.ends) ended = true;
    views.push({
      option,
      label: row.objectName ? `${row.objectName}: ${row.text}` : row.text,
      detail: drawThen(row.outcome, question.draw.seat),
      optional: row.optional,
      enabled: on,
      off: !on,
      notReached: on && notReached,
    });
  }
  return views;
}

/** The order the list starts in (the engine's default, the one the agents choose) and the optional rows that start on (all of them). */
export function drawListStart(question: DrawQuestion): {
  order: string[];
  enabled: Set<string>;
} {
  return {
    order: question.choices.map((c) => c.option),
    enabled: new Set(question.choices.filter((c) => c.optional).map((c) => c.option)),
  };
}

/** The order with the row at `index` moved by `by` places (up is -1); unchanged at the ends. */
export function moveRow(order: readonly string[], index: number, by: number): string[] {
  const to = index + by;
  if (index < 0 || index >= order.length || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  const [row] = next.splice(index, 1);
  if (row !== undefined) next.splice(to, 0, row);
  return next;
}

/** The answer: `plan:` and the keys of the rows applied (the optional ones that are on), in the order of the list. */
export function drawPlan(
  question: DrawQuestion,
  order: readonly string[],
  enabled: ReadonlySet<string>,
): string {
  const keys = order.filter((option) => {
    const row = question.choices.find((c) => c.option === option);
    return row !== undefined && (!row.optional || enabled.has(option));
  });
  return `plan:${keys.join(',')}`;
}

/** The prompt of the dialog. */
export const DRAW_ORDER_PROMPT =
  'You would draw a card. Several effects replace that. Put them in the order to apply and switch off the ones you do not want; the first one applies.';
