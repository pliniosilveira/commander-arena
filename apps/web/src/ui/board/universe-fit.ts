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

const px = (v: string): number => Number.parseFloat(v) || 0;

/** The width a zone's cards need at the line width it has now, with the room around them (`.board-zone`). */
function zoneWidth(zone: HTMLElement): number {
  const style = getComputedStyle(zone);
  const room = zone.offsetWidth - zone.clientWidth + px(style.paddingLeft) + px(style.paddingRight);
  const line = zone.querySelector<HTMLElement>('.board-row-scroll');
  return Math.max(px(style.minWidth), (line?.offsetWidth ?? 0) + room);
}

/** The width a line of the field needs: a zone, or zones side by side (or one under the other). */
function rowWidth(row: HTMLElement): number {
  if (row.classList.contains('board-zone')) return zoneWidth(row);
  // The piles' zones are the back line's too (`.board-piles` is `display: contents`).
  const zones = [
    ...row.querySelectorAll<HTMLElement>(
      ':scope > .board-zone, :scope > .board-piles > .board-zone',
    ),
  ];
  if (zones.length === 0)
    return (row.querySelector<HTMLElement>('.board-row-scroll') ?? row).offsetWidth;
  const widths = zones.map(zoneWidth);
  const first = zones[0]?.offsetTop ?? 0;
  if (!zones.every((z) => z.offsetTop === first)) return Math.max(...widths);
  const gap = px(getComputedStyle(row).columnGap);
  return widths.reduce((a, b) => a + b, 0) + gap * (zones.length - 1);
}

/**
 * The width and the natural height of a mat's info column (`mat-column.css`), which stands beside the
 * field. It does not depend on the line width, so it is read once for a mat. The column stretches to
 * the height of the mat, so it is read while it does not.
 */
function columnSize(mat: HTMLElement): MatSize {
  const strip = mat.querySelector<HTMLElement>(':scope > .board-strip');
  if (strip === null) return { width: 0, height: 0 };
  const before = strip.style.alignSelf;
  strip.style.alignSelf = 'start';
  const size = { width: strip.offsetWidth, height: strip.offsetHeight };
  strip.style.alignSelf = before;
  return size;
}

/** The size of a mat's cards at the line width it has now: its column, its zones and the room around them. */
function measureMat(mat: HTMLElement, cellWidth: number, column: MatSize): MatSize {
  const field = mat.querySelector<HTMLElement>(':scope > .board-field');
  const track = field?.querySelector<HTMLElement>('.board-field-track') ?? null;
  if (field === null || track === null) return { width: cellWidth, height: 0 };
  const fieldStyle = getComputedStyle(field);
  const padX = px(fieldStyle.paddingLeft) + px(fieldStyle.paddingRight);
  const padY = px(fieldStyle.paddingTop) + px(fieldStyle.paddingBottom);
  const gap = px(getComputedStyle(track).rowGap);
  const rows = [...track.children].filter(
    (el): el is HTMLElement => el instanceof HTMLElement && el.offsetHeight > 0,
  );
  let rowsHeight = Math.max(0, rows.length - 1) * gap;
  let width = 0;
  for (const row of rows) {
    rowsHeight += row.offsetHeight;
    width = Math.max(width, rowWidth(row));
  }
  return {
    width: Math.max(cellWidth, width + padX + column.width),
    height: Math.max(column.height, padY + rowsHeight),
  };
}

/**
 * Gives each of `mats` the line width that keeps it to the shape of its cell, then lets every mat of
 * `all` (the table's mats) use the whole width of its column. `view` is the size of the window onto
 * the table, `cols` the number of columns of mats (rows are always two).
 */
export function fitMats(
  mats: readonly HTMLElement[],
  view: MatSize,
  cols: 1 | 2,
  all: readonly HTMLElement[] = mats,
): void {
  const cellWidth = (view.width - 10) / cols;
  const cellHeight = (view.height - 10) / 2;
  if (cellWidth <= 0 || cellHeight <= 0) return;
  for (const mat of mats) {
    const field = mat.querySelector<HTMLElement>(':scope > .board-field');
    if (field === null) continue;
    const style = getComputedStyle(field);
    const padX = px(style.paddingLeft) + px(style.paddingRight);
    const column = columnSize(mat);
    // A mat that takes both columns of its row (`.u-wide`) has the whole width for its cell.
    const width = mat.classList.contains('u-wide') ? view.width - 10 : cellWidth;
    const measure = (line: number): MatSize => {
      mat.style.setProperty(LINE, `${line}px`);
      return measureMat(mat, width, column);
    };
    // Every row on one line: the widest the lines need to be. A zone's line is 24px narrower than
    // the mat's line (`.board-zone > .board-row > .board-row-scroll`) and the zone's own padding and
    // border are counted in its width, so the line needs those 24px back, or its last card wraps
    // (issue 787: a mat grew upward by one card while it had room sideways).
    const single = measure(100000).width - padX - column.width + 24;
    const line = fitWidth(
      {
        min: Math.max(160, width - column.width - padX - 4),
        max: single,
        aspect: cellHeight / width,
      },
      measure,
    );
    // Issue 787: the table moves, so a mat grows sideways before its lines wrap: a line wraps only
    // once it would be wider than two views.
    const wide = Math.min(Math.max(single, line), Math.max(line, 2 * view.width));
    mat.dataset.fitLine = String(Math.round(wide));
  }
  // Each mat at its own fit first, so a column is as wide as its widest mat needs now.
  for (const mat of all) {
    const own = mat.dataset.fitLine;
    if (own !== undefined) mat.style.setProperty(LINE, `${own}px`);
  }
  // A mat shares its column with the widest mat of that column: its lines take the whole width of
  // the column, so it wraps less, is shorter and leaves less of the table empty. Its cards still need
  // no more than the column, so the column does not grow.
  for (const mat of all) {
    const field = mat.querySelector<HTMLElement>(':scope > .board-field');
    if (field === null) continue;
    const style = getComputedStyle(field);
    const strip = mat.querySelector<HTMLElement>(':scope > .board-strip');
    const room =
      mat.clientWidth -
      (strip?.offsetWidth ?? 0) -
      px(style.paddingLeft) -
      px(style.paddingRight) -
      4;
    const line = px(mat.dataset.fitLine ?? '');
    if (room > line) mat.style.setProperty(LINE, `${Math.floor(room)}px`);
  }
}
