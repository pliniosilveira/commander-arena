/**
 * The table: every player's mat lies on one ground, two above and two below for four players, one
 * above the other for two. A mat is at least its cell of the screen (half the view, or the whole
 * width with one column); when its cards no longer fit at their own size it grows instead of
 * shrinking them, keeping to the shape of its cell (`universe-fit.ts`), and the ground grows past
 * the screen. The player moves over it with the camera of `universe-camera.ts`. Each player's cards
 * lean toward the middle of the table: a mat on the left holds them at its right edge, a mat above
 * has its creatures at the bottom.
 */
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import './table-mats.css';
import './universe.css';
import { useUniverseCamera } from './universe-camera';
import { fitMats } from './universe-fit';

export interface UniverseMat {
  readonly seat: number;
  /** The colour of the mat (`table-mats.css`): `me`, `opp1`, `opp2` or `opp3`. */
  readonly tone: string;
  readonly active: boolean;
  /** A creature attacks this player in the combat on the table: the mat is ringed in red. */
  readonly attacked?: boolean;
  /** 1 is the left column (the only one on a two-player board), 2 the right. */
  readonly col: 1 | 2;
  /** 1 is the row above, 2 the row below. */
  readonly row: 1 | 2;
  /** The strip and the field, already in the order the row asks for (strip on the outer edge). */
  readonly content: ReactNode;
}

export function Universe({
  mats,
  cols,
  mySeat,
}: {
  mats: readonly UniverseMat[];
  cols: 1 | 2;
  mySeat: number;
}) {
  const viewRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLDivElement>(null);
  const camera = useUniverseCamera(viewRef, groundRef, mySeat);
  // What the line widths of each mat were last fitted to: the view's size and the mat's cards. A mat
  // is fitted again only when one of them changes (a fit lays the mat out about ten times).
  const fitted = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    const view = viewRef.current;
    const ground = groundRef.current;
    if (view === null || ground === null) return;
    const fit = () => {
      const size = { width: view.clientWidth, height: view.clientHeight };
      const scale = getComputedStyle(view).getPropertyValue('--text-scale');
      const stale: HTMLElement[] = [];
      for (const mat of ground.querySelectorAll<HTMLElement>(':scope > .u-mat')) {
        const seat = mat.dataset.matSeat ?? '';
        const cards = mat.querySelectorAll('[data-object-id]').length;
        const attached = mat.querySelectorAll('.board-attach').length;
        const key = `${size.width}x${size.height}|${scale}|${cols}|${cards}.${attached}`;
        if (fitted.current.get(seat) === key) continue;
        fitted.current.set(seat, key);
        stale.push(mat);
      }
      if (stale.length > 0) fitMats(stale, size, cols);
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(view);
    return () => resize.disconnect();
  });
  return (
    <div className="u-view" ref={viewRef}>
      <div
        className={`u-ground u-cols-${cols}`}
        ref={groundRef}
        data-table-cam
        data-zoomed-out={camera.zoomedOut}
      >
        {mats.map((m) => (
          <div
            key={m.seat}
            className={`tbl-mat u-mat u-col-${cols === 1 ? 'single' : m.col} u-row-${m.row}${m.active ? ' is-active-mat' : ''}${m.attacked === true ? ' is-attacked' : ''}`}
            style={{ gridColumn: m.col, gridRow: m.row }}
            data-mat-seat={m.seat}
            data-mat-tone={m.tone}
          >
            {m.content}
          </div>
        ))}
      </div>
      <div className="u-controls">
        <button type="button" onClick={() => camera.zoomBy(1 / 1.25)} title="Zoom out (key -)">
          −
        </button>
        <button type="button" onClick={camera.toggleZoom} title="Key Z">
          {camera.zoomedOut ? 'Cards at full size' : 'Whole table'} <kbd>Z</kbd>
        </button>
        <button type="button" onClick={() => camera.zoomBy(1.25)} title="Zoom in (key +)">
          +
        </button>
        <button type="button" onClick={camera.toMyMat} title="Key H">
          My mat <kbd>H</kbd>
        </button>
      </div>
    </div>
  );
}
