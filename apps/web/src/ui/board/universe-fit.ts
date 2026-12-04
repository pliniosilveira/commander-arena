/**
 * How wide the lines of a mat are (`Universe.tsx`): a mat keeps close to the shape of its cell of the
 * screen. With few cards it is the cell itself. As cards come, each row of cards grows sideways and
 * wraps into more lines; the line width is chosen so that the mat is no taller, for its width, than
 * the cell: a mat that would be too tall gets longer lines (it grows sideways), and one that would be
 * too wide gets shorter lines (it grows downward). The search is pure (`fitWidth`, unit tested); the
 * DOM part only measures a mat at a given line width.
 */

/** The size a mat's cards take at one line width, in pixels. */
export interface MatSize {
  readonly width: number;
  readonly height: number;
}

/** The line widths tried, and the shape to keep (height over width). */
export interface FitRange {
  /** The narrowest line: the one that makes the mat as wide as its cell. */
  readonly min: number;
  /** The widest line worth trying: every row on one line. */
  readonly max: number;
  /** Height over width of the cell the mat stands in. */
  readonly aspect: number;
}

/** Lines closer than this to the best width are as good as it: the search stops. */
const STEP = 24;

/**
 * The narrowest line width at which the mat is no taller, for its width, than the cell, between
 * `min` and `max`. `measure` lays the mat out at a line width and returns its size; a wider line
 * never makes the mat taller, so the search halves the range each time (about eight layouts).
 */
export function fitWidth(range: FitRange, measure: (line: number) => MatSize): number {
  const fits = (line: number): boolean => {
    const size = measure(line);
    return size.height <= range.aspect * size.width + 0.5;
  };
  const min = Math.round(range.min);
  const max = Math.max(min, Math.round(range.max));
  if (fits(min)) return min;
  if (!fits(max)) return max;
  let lo = min;
  let hi = max;
  while (hi - lo > STEP) {
    const mid = Math.round((lo + hi) / 2);
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** The property that holds the line width of a mat (`universe.css`). */
const LINE = '--u-row-max';

/** The size of a mat's cards at the line width it has now: its strip, its rows and the room around them. */
function measureMat(mat: HTMLElement, cellWidth: number): MatSize {
  const strip = mat.querySelector<HTMLElement>(':scope > .board-strip');
  const field = mat.querySelector<HTMLElement>(':scope > .board-field');
  const track = field?.querySelector<HTMLElement>('.board-field-track') ?? null;
  if (field === null || track === null) return { width: cellWidth, height: 0 };
  const fieldStyle = getComputedStyle(field);
  const padX =
    Number.parseFloat(fieldStyle.paddingLeft) + Number.parseFloat(fieldStyle.paddingRight);
  const padY =
    Number.parseFloat(fieldStyle.paddingTop) + Number.parseFloat(fieldStyle.paddingBottom);
  const gap = Number.parseFloat(getComputedStyle(track).rowGap) || 0;
  const rows = [...track.children].filter((el): el is HTMLElement => el instanceof HTMLElement);
  let height = (strip?.offsetHeight ?? 0) + padY + Math.max(0, rows.length - 1) * gap;
  let width = 0;
  for (const row of rows) {
    height += row.offsetHeight;
    // A row of creatures is as wide as the field; its line of cards is what has a width of its own.
    const line = row.querySelector<HTMLElement>(':scope > .board-row-scroll') ?? row;
    width = Math.max(width, line.offsetWidth);
  }
  return { width: Math.max(cellWidth, width + padX), height };
}

/**
 * Gives each of `mats` the line width that keeps it to the shape of its cell. `view` is the size of
 * the window onto the table, `cols` the number of columns of mats (rows are always two).
 */
export function fitMats(mats: readonly HTMLElement[], view: MatSize, cols: 1 | 2): void {
  const cellWidth = (view.width - 10) / cols;
  const cellHeight = (view.height - 10) / 2;
  if (cellWidth <= 0 || cellHeight <= 0) return;
  for (const mat of mats) {
    const field = mat.querySelector<HTMLElement>(':scope > .board-field');
    if (field === null) continue;
    const style = getComputedStyle(field);
    const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
    const measure = (line: number): MatSize => {
      mat.style.setProperty(LINE, `${line}px`);
      return measureMat(mat, cellWidth);
    };
    // Every row on one line: the widest the lines need to be.
    const single = measure(100000).width - padX;
    const line = fitWidth(
      { min: Math.max(160, cellWidth - padX - 4), max: single, aspect: cellHeight / cellWidth },
      measure,
    );
    mat.style.setProperty(LINE, `${line}px`);
  }
}
