/**
 * The list of the replacement effects of one draw (CR 616.1) as pure models: the rows in the player's order, the switch of an optional row, the rows not reached, the answer. No DOM.
 */
import type { ChooseOptionDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  type DrawQuestion,
  drawListStart,
  drawPlan,
  drawQuestionOf,
  drawRowViews,
  drawThen,
  moveRow,
} from '../src/ui/decisions/draw-order';
import { replacementPrompt, replacementTitle } from '../src/ui/decisions/option-names';

const question: DrawQuestion = {
  draw: { seat: 0, library: 5 },
  choices: [
    {
      kind: 'dredge',
      option: 'dredge:o1',
      text: 'Dredge 2: mill 2 cards and return it to your hand',
      optional: true,
      objectName: 'Deep Memory',
      count: 2,
      outcome: { by: 0, draws: 0, ends: true },
    },
    {
      kind: 'drawReveal',
      option: 'drawReveal:o2',
      text: 'Choose land or nonland and reveal cards',
      optional: true,
      objectName: 'Open Hand',
      outcome: { by: 0, draws: 0, ends: true },
    },
    {
      kind: 'drawInstead',
      option: 'drawInstead:o3',
      text: 'Draw 2 cards instead',
      optional: false,
      objectName: 'Draw Reign',
      outcome: { by: 0, draws: 2, ends: false },
    },
    {
      kind: 'drawRedirect',
      option: 'drawRedirect:o4',
      text: 'Skip that draw; its controller draws a card instead',
      optional: false,
      objectName: 'Draw Thief',
      outcome: { by: 1, draws: 1, ends: true },
    },
  ],
};

describe('the list of the replacements of a draw', () => {
  test('it starts in the engine order with every optional row on, and the answer is the plan of the rows that are on', () => {
    const { order, enabled } = drawListStart(question);
    expect(order).toEqual(['dredge:o1', 'drawReveal:o2', 'drawInstead:o3', 'drawRedirect:o4']);
    expect([...enabled]).toEqual(['dredge:o1', 'drawReveal:o2']);
    expect(drawPlan(question, order, enabled)).toBe(
      'plan:dredge:o1,drawReveal:o2,drawInstead:o3,drawRedirect:o4',
    );
  });

  test('an optional row switched off is left out of the plan and dimmed; one that is not optional cannot be switched off', () => {
    const { order } = drawListStart(question);
    const enabled = new Set(['drawReveal:o2']);
    expect(drawPlan(question, order, enabled)).toBe(
      'plan:drawReveal:o2,drawInstead:o3,drawRedirect:o4',
    );
    const views = drawRowViews(question, order, enabled);
    expect(views.map((v) => [v.option, v.off])).toEqual([
      ['dredge:o1', true],
      ['drawReveal:o2', false],
      ['drawInstead:o3', false],
      ['drawRedirect:o4', false],
    ]);
  });

  test('a row that replaces the draw with something that is not a draw ends the chain: the rows below it are not reached', () => {
    const { order, enabled } = drawListStart(question);
    const views = drawRowViews(question, order, enabled);
    // Dredge is first and on: everything below is not reached.
    expect(views.map((v) => v.notReached)).toEqual([false, true, true, true]);
    // With dredge off, the revealing row is the first that ends the chain.
    const off = drawRowViews(question, order, new Set(['drawReveal:o2']));
    expect(off.map((v) => v.notReached)).toEqual([false, false, true, true]);
    // "Draw two instead" first makes new draws, so the rows below it are still in play.
    const instead = drawRowViews(
      question,
      ['drawInstead:o3', 'drawRedirect:o4', 'dredge:o1'],
      enabled,
    );
    expect(instead.map((v) => v.notReached)).toEqual([false, false, true]);
  });

  test('moving a row changes the order of the plan', () => {
    const { order, enabled } = drawListStart(question);
    const moved = moveRow(moveRow(order, 3, -1), 2, -1);
    expect(moved).toEqual(['dredge:o1', 'drawRedirect:o4', 'drawReveal:o2', 'drawInstead:o3']);
    expect(moveRow(order, 0, -1)).toEqual(order);
    expect(moveRow(order, 3, 1)).toEqual(order);
    expect(drawPlan(question, ['drawRedirect:o4', ...order.slice(0, 3)], enabled)).toBe(
      'plan:drawRedirect:o4,dredge:o1,drawReveal:o2,drawInstead:o3',
    );
  });

  test('the words: what each row leads to, the title and the prompt', () => {
    expect(drawThen({ by: 0, draws: 2 }, 0)).toBe('Then: you draw 2 cards');
    expect(drawThen({ by: 1, draws: 1 }, 0)).toBe('Then: Player 2 draws a card');
    expect(drawThen({ by: 0, draws: 0 }, 0)).toBe('Then: no card is drawn');
    const d = { replacement: question } as Pick<ChooseOptionDecision, 'replacement'>;
    expect(drawQuestionOf(d)).toBe(question);
    expect(replacementTitle(d)).toBe('Draw replacement');
    expect(replacementPrompt(question)).toContain('You would draw a card');
  });
});
