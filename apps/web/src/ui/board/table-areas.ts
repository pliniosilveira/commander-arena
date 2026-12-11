/**
 * The cells of the table board's own grid (docs/MORE_OPPONENTS_INVESTIGATION.md, "Board plan"): your
 * hand at the bottom left (22 of 30 columns) and the flow cell (turn, stack, decision), a column at
 * the right edge for the full height, the other 8. The mats of the players are not placed here but
 * by `Universe.tsx`: the first opponent above on the left, the second above on the right, the third
 * below on the right, with you below on the left; a mat keeps its place for the whole game. A pure
 * function of the opponent count. One opponent in a game of two is today's board (`Board.tsx`).
 */

export type TableCellKey = 'opp1' | 'opp2' | 'opp3' | 'me' | 'flow';

export interface TableCell {
  readonly key: TableCellKey;
  /** 1 is the top row, 2 the bottom row. */
  readonly row: 1 | 2;
  /** First column, from 1. */
  readonly col: number;
  readonly colSpan: number;
}

export interface TableAreas {
  readonly columns: 30;
  readonly cells: readonly TableCell[];
  /** The CSS `grid-template-areas` value that names each cell by its key. */
  readonly gridTemplateAreas: string;
}

const COLUMNS = 30;
const ME_SPAN = 22;

/**
 * The areas for one to three opponents (one is what is left when the others lost); any other count
 * is a `RangeError`. A game that started with one opponent is `Board.tsx`, not this board.
 */
export function tableAreas(opponents: number): TableAreas {
  if (opponents < 1 || opponents > 3) {
    throw new RangeError(`tableAreas: ${opponents} opponents; the table board draws 1 to 3`);
  }
  const span = COLUMNS / opponents;
  const keys: readonly TableCellKey[] = (['opp1', 'opp2', 'opp3'] as const).slice(0, opponents);
  const cells: TableCell[] = [
    ...keys.map((key, i) => ({ key, row: 1 as const, col: 1 + i * span, colSpan: span })),
    { key: 'me', row: 2, col: 1, colSpan: ME_SPAN },
    { key: 'flow', row: 2, col: ME_SPAN + 1, colSpan: COLUMNS - ME_SPAN },
  ];
  const rowText = (row: 1 | 2): string =>
    `"${cells
      .filter((c) => c.row === row)
      .flatMap((c) => Array.from({ length: c.colSpan }, () => c.key))
      .join(' ')}"`;
  return { columns: COLUMNS, cells, gridTemplateAreas: `${rowText(1)} ${rowText(2)}` };
}
