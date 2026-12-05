/**
 * The line width of a mat on the table (`universe-fit.ts`): the mat keeps close to the shape of its
 * cell, growing sideways when it would be too tall and downward when it would be too wide.
 */
import { describe, expect, test } from 'vitest';
import { fitWidth, type MatSize } from '../src/ui/board/universe-fit';

/**
 * A mat of `count` cards `card` pixels wide (gaps included) and `line` pixels tall per line of
 * cards, in a cell `cell` pixels wide: the cards wrap at the line width.
 */
function mat(count: number, card: number, line: number, cell: number) {
  const layouts: number[] = [];
  const measure = (width: number): MatSize => {
    layouts.push(width);
    const perLine = Math.max(1, Math.floor(width / card));
    const lines = Math.ceil(count / perLine);
    return { width: Math.max(cell, Math.min(count, perLine) * card), height: lines * line };
  };
  return { measure, layouts };
}

describe('the line width of a mat', () => {
  test('a mat whose cards fit its cell stays the cell', () => {
    const m = mat(6, 200, 150, 680);
    expect(fitWidth({ min: 680, max: 1200, aspect: 0.5 }, m.measure)).toBe(680);
    expect(m.layouts).toEqual([680]);
  });

  test('a mat that would be too tall gets longer lines: it grows sideways', () => {
    // 40 cards: three to a line of the cell would be 14 lines, far taller than the cell's shape.
    const m = mat(40, 200, 180, 680);
    const line = fitWidth({ min: 680, max: 8000, aspect: 0.5 }, m.measure);
    const size = m.measure(line);
    expect(line).toBeGreaterThan(680);
    expect(size.height).toBeLessThanOrEqual(0.5 * size.width + 0.5);
    // A line one search step narrower would make the mat too tall.
    const narrower = m.measure(line - 30);
    expect(narrower.height).toBeGreaterThan(0.5 * narrower.width);
    // About eight layouts, not one per width.
    expect(m.layouts.length).toBeLessThan(14);
  });

  test('a mat never grows wider than its cards on one line', () => {
    const m = mat(5, 200, 900, 680);
    expect(fitWidth({ min: 680, max: 1000, aspect: 0.5 }, m.measure)).toBe(1000);
  });

  test('a wide, short cell asks for longer lines than a tall one', () => {
    const wide = fitWidth({ min: 680, max: 8000, aspect: 0.3 }, mat(40, 200, 180, 680).measure);
    const tall = fitWidth({ min: 680, max: 8000, aspect: 0.8 }, mat(40, 200, 180, 680).measure);
    expect(wide).toBeGreaterThan(tall);
  });
});
