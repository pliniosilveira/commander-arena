/**
 * The camera over the table (`Universe.tsx`). All mats lie on one ground larger than the screen when the boards are full. The player moves it:
 * a drag on the ground (on a card too, when the press moves) or Shift with the wheel pans it; the
 * wheel (a mouse wheel or a trackpad's scroll), a pinch or the keys - and + zoom freely around the
 * pointer, up to four times the cards' own size, and Z switches between the cards' own size
 * and the whole table. The game never moves it by itself.
 *
 * What it promises the rest of the page: overlays that measure tiles (block arrows, stack arrows, a
 * popover) hear `CAMERA_MOVE_EVENT` on the window for every frame of a move.
 */
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const CAMERA_MOVE_EVENT = 'table-camera-move';

/**
 * Where a `position: fixed` box inside `el` is placed from: the window, or the ground while the
 * camera has moved it (a transformed element holds its fixed descendants, and scales them).
 */
export function fixedFrame(el: Element): {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly scale: number;
} {
  const cam = el.closest('[data-table-cam]');
  if (cam instanceof HTMLElement && getComputedStyle(cam).transform !== 'none') {
    const r = cam.getBoundingClientRect();
    const scale = cam.offsetWidth > 0 ? r.width / cam.offsetWidth : 1;
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, scale };
  }
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, scale: 1 };
}

/** `whole` follows the size of the table (it stays whole when it grows); `free` is any other zoom. */
export type Zoom = 'normal' | 'whole' | 'free';

interface Cam {
  readonly x: number;
  readonly y: number;
  readonly s: number;
}

/** How far (px) the mouse moves before a press becomes a pan, not a click. */
const DRAG_SLOP = 5;
/** What keeps its own mouse behavior: a press on it never pans (a card that may be picked up is one). */
const INTERACTIVE = 'a, input, select, textarea, [draggable="true"]';
/** The ground may be pulled this far past its edges (a share of the view), so what a panel covers can be brought out. */
const SLACK = 0.3;
/** The least a duel's mats take of the view's width, on the whole table: cards widen them. */
const DUEL_MIN_SHARE = 0.6;
/** How long the ground keeps its size before the camera takes its start place, in milliseconds. */
const START_SETTLE_MS = 250;
/** The free zoom goes from the whole table (or half size, when the whole table is larger) to this. */
const MAX_SCALE = 4;
const MIN_SCALE_AT_MOST = 0.5;
/** One step of a key or a button. */
const KEY_STEP = 1.25;
/** One move of a button or a key, in milliseconds. */
const MOVE_MS = 220;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Places the ground on one axis. `cover` is how far a panel reaches in over the far end of the view
 * (the flow cell at the bottom right): the ground can always be pulled that far, so every card can be
 * brought out from under it. A ground smaller than the view is centred and moves only that way; a
 * larger one is kept in reach, with some room past its edges.
 */
function place(pos: number, size: number, view: number, cover: number): number {
  if (size <= view) {
    const mid = (view - size) / 2;
    return clamp(pos, Math.min(mid, view - size - cover), mid);
  }
  return clamp(pos, view - size - Math.max(view * SLACK, cover), view * SLACK);
}

/** How far the panels that lie over the view (`data-covers-table`: the flow cell) reach in from its right and bottom edges. */
function coverOf(view: HTMLElement): { readonly x: number; readonly y: number } {
  const v = view.getBoundingClientRect();
  let x = 0;
  let y = 0;
  for (const el of view.parentElement?.querySelectorAll('[data-covers-table]') ?? []) {
    const r = el.getBoundingClientRect();
    const over = r.width > 0 && r.left < v.right && r.right > v.left && r.top < v.bottom;
    if (!over || r.bottom <= v.top) continue;
    x = Math.max(x, v.right - r.left);
    y = Math.max(y, v.bottom - r.top);
  }
  return { x: clamp(x, 0, v.width), y: clamp(y, 0, v.height) };
}

export interface UniverseCamera {
  /** The cards are drawn smaller than their own size. */
  readonly zoomedOut: boolean;
  readonly toggleZoom: () => void;
  /** Zooms in (factor above 1) or out around the middle of the view. */
  readonly zoomBy: (factor: number) => void;
  readonly toMyMat: () => void;
}

/**
 * The camera of one universe: `view` clips, `ground` holds the mats and is moved. `mySeat` is the mat
 * "My mat" brings back. The minimum size of a mat follows the view (`--u-view-w`, `--u-view-h`).
 */
export function useUniverseCamera(
  viewRef: RefObject<HTMLElement | null>,
  groundRef: RefObject<HTMLElement | null>,
  mySeat: number,
): UniverseCamera {
  const cam = useRef<Cam>({ x: 0, y: 0, s: 1 });
  const zoomRef = useRef<Zoom>('normal');
  const started = useRef(false);
  const outRef = useRef(false);
  const [zoomedOut, setZoomedOut] = useState(false);
  // Every move of the camera goes through here (the start's too): once the player has moved it, the
  // start place, which waits for the ground to keep its size, no longer replaces where they went.
  const setZoom = useCallback((z: Zoom) => {
    zoomRef.current = z;
    started.current = true;
  }, []);

  const sizes = useCallback(() => {
    const view = viewRef.current;
    const ground = groundRef.current;
    if (view === null || ground === null) return null;
    return {
      vw: view.clientWidth,
      vh: view.clientHeight,
      gw: ground.offsetWidth,
      gh: ground.offsetHeight,
    };
  }, [viewRef, groundRef]);

  const fitScale = useCallback(() => {
    const m = sizes();
    if (m === null || m.gw === 0 || m.gh === 0) return 1;
    return Math.min(1, m.vw / m.gw, m.vh / m.gh);
  }, [sizes]);

  // The whole table, in the middle of the view.
  const wholeCam = useCallback((): Cam => {
    const m = sizes();
    const s = fitScale();
    if (m === null) return { x: 0, y: 0, s };
    return { x: (m.vw - m.gw * s) / 2, y: (m.vh - m.gh * s) / 2, s };
  }, [sizes, fitScale]);

  // Overlays follow every frame of an animated move.
  const announce = useCallback((ms: number) => {
    window.dispatchEvent(new Event(CAMERA_MOVE_EVENT));
    if (ms <= 0) return;
    const end = performance.now() + ms + 40;
    const tick = () => {
      window.dispatchEvent(new Event(CAMERA_MOVE_EVENT));
      if (performance.now() < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, []);

  const apply = useCallback(
    (next: Cam, animate: boolean) => {
      const ground = groundRef.current;
      const m = sizes();
      const view = viewRef.current;
      if (ground === null || view === null || m === null) return;
      const cover = coverOf(view);
      const placed = {
        s: next.s,
        x: place(next.x, m.gw * next.s, m.vw, cover.x),
        y: place(next.y, m.gh * next.s, m.vh, cover.y),
      };
      cam.current = placed;
      const out = placed.s < 0.999;
      if (out !== outRef.current) {
        outRef.current = out;
        setZoomedOut(out);
      }
      ground.style.transition = animate ? `transform ${MOVE_MS}ms ease` : 'none';
      ground.style.transform = `translate(${placed.x}px, ${placed.y}px) scale(${placed.s})`;
      // The camera's scale, so a mark that must keep its size on screen (the active mat's glow) can undo it.
      ground.style.setProperty('--cam-s', String(placed.s));
      announce(animate ? MOVE_MS : 0);
    },
    [groundRef, viewRef, sizes, announce],
  );

  // Your mat whole: at the cards' own size when it fits, else drawn smaller, down to half size; a mat
  // still larger than the view then shows its inner corner (where its cards lie).
  const myMatCam = useCallback((): Cam | null => {
    const ground = groundRef.current;
    const m = sizes();
    const mat = ground?.querySelector<HTMLElement>(`[data-mat-seat="${mySeat}"]`);
    if (m === null || mat === null || mat === undefined || mat.offsetWidth === 0) return null;
    const s = clamp(
      Math.min(m.vw / mat.offsetWidth, m.vh / mat.offsetHeight),
      MIN_SCALE_AT_MOST,
      1,
    );
    const left = mat.offsetLeft * s;
    const top = mat.offsetTop * s;
    const w = mat.offsetWidth * s;
    const h = mat.offsetHeight * s;
    // The inner edge of a mat on the left is its right edge, of one on the right its left edge; a
    // mat alone in its row holds its cards in the middle.
    const inner = mat.classList.contains('u-col-1')
      ? 'right'
      : mat.classList.contains('u-col-2')
        ? 'left'
        : 'middle';
    const innerBottom = mat.classList.contains('u-row-1');
    const x =
      w <= m.vw || inner === 'middle'
        ? m.vw / 2 - (left + w / 2)
        : inner === 'right'
          ? m.vw - (left + w)
          : -left;
    const y = h <= m.vh ? m.vh / 2 - (top + h / 2) : innerBottom ? m.vh - (top + h) : -top;
    // On an axis where the whole ground fits, it stays in the middle (a pan may still move it).
    return {
      x: m.gw * s <= m.vw ? (m.vw - m.gw * s) / 2 : x,
      y: m.gh * s <= m.vh ? (m.vh - m.gh * s) / 2 : y,
      s,
    };
  }, [groundRef, sizes, mySeat]);

  const toMyMat = useCallback(() => {
    const next = myMatCam();
    if (next === null) return;
    setZoom('normal');
    apply(next, true);
  }, [myMatCam, apply, setZoom]);

  const toggleZoom = useCallback(() => {
    const m = sizes();
    if (m === null) return;
    if (cam.current.s >= 0.999) {
      setZoom('whole');
      apply(wholeCam(), true);
      return;
    }
    // Back to the cards' own size around the middle of the view.
    const { x, y, s } = cam.current;
    const px = (m.vw / 2 - x) / s;
    const py = (m.vh / 2 - y) / s;
    setZoom('normal');
    apply({ x: m.vw / 2 - px, y: m.vh / 2 - py, s: 1 }, true);
  }, [sizes, wholeCam, apply, setZoom]);

  // The free zoom, around a point of the view (the pointer, or the middle of the view).
  const zoomAt = useCallback(
    (factor: number, px: number, py: number, animate: boolean) => {
      const { x, y, s } = cam.current;
      const lo = Math.min(fitScale(), MIN_SCALE_AT_MOST);
      const next = clamp(s * factor, lo, MAX_SCALE);
      if (next === s) return;
      setZoom('free');
      apply({ x: px - ((px - x) * next) / s, y: py - ((py - y) * next) / s, s: next }, animate);
    },
    [fitScale, apply, setZoom],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const m = sizes();
      if (m === null) return;
      zoomAt(factor, m.vw / 2, m.vh / 2, true);
    },
    [sizes, zoomAt],
  );

  // The minimum size of a mat follows the view; a change of the view or the ground keeps the ground
  // in reach (and whole, at the whole stop). The game starts on the whole table once the ground keeps its size.
  useLayoutEffect(() => {
    const view = viewRef.current;
    const ground = groundRef.current;
    if (view === null || ground === null) return;
    let startTimer = 0;
    const settle = () => {
      ground.style.setProperty('--u-view-w', `${view.clientWidth}px`);
      ground.style.setProperty('--u-view-h', `${view.clientHeight}px`);
      // One column (a duel): when the mats are taller than the view the whole table is drawn
      // scaled down, and a column only one view wide would be a narrow strip in the middle of it.
      // The column is at least a share of the view once scaled back up, so an early table is not
      // mostly empty; its cards widen it from there. The height does not depend on this width.
      if (ground.classList.contains('u-cols-1')) {
        const scale =
          ground.offsetHeight > 0 ? Math.min(1, view.clientHeight / ground.offsetHeight) : 1;
        ground.style.setProperty(
          '--u-col-min',
          `${Math.floor((view.clientWidth * DUEL_MIN_SHARE) / scale)}px`,
        );
      }
      // The rows measure themselves after the first layout: the start waits until the ground has
      // kept its size for a moment.
      if (!started.current) {
        window.clearTimeout(startTimer);
        startTimer = window.setTimeout(() => {
          if (started.current || view.clientWidth === 0 || ground.offsetWidth === 0) return;
          // The game starts on the whole table, every board in view, however small that draws the
          // cards: the wheel, Z or H brings them close enough to read.
          setZoom('whole');
          apply(wholeCam(), false);
        }, START_SETTLE_MS);
        return;
      }
      if (zoomRef.current === 'whole') apply(wholeCam(), false);
      else apply(cam.current, false);
    };
    settle();
    const observer = new ResizeObserver(settle);
    observer.observe(view);
    observer.observe(ground);
    return () => {
      window.clearTimeout(startTimer);
      observer.disconnect();
    };
  }, [viewRef, groundRef, wholeCam, apply, setZoom]);

  // Pan: a drag with the mouse on the ground (a press that does not move is still a click), or Shift
  // with the wheel. The wheel without Shift zooms.
  useEffect(() => {
    const view = viewRef.current;
    if (view === null) return;
    let pointer: number | null = null;
    let moved = false;
    let start = { px: 0, py: 0, x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target instanceof Element && e.target.closest(INTERACTIVE) !== null) return;
      pointer = e.pointerId;
      moved = false;
      start = { px: e.clientX, py: e.clientY, x: cam.current.x, y: cam.current.y };
    };
    const onMove = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      const dx = e.clientX - start.px;
      const dy = e.clientY - start.py;
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_SLOP) return;
        moved = true;
        started.current = true;
        view.setPointerCapture(e.pointerId);
        view.classList.add('u-dragging');
      }
      apply({ x: start.x + dx, y: start.y + dy, s: cam.current.s }, false);
    };
    const onEnd = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      view.classList.remove('u-dragging');
      if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
    };
    const onClick = (e: MouseEvent) => {
      if (!moved) return;
      moved = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // The wheel always zooms around the pointer (a mouse wheel, a smooth wheel, a
      // trackpad scroll or pinch); Shift + wheel pans. A drag on the ground pans too.
      if (!e.shiftKey) {
        const r = view.getBoundingClientRect();
        const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
        const dy = clamp(e.deltaY * lines, -120, 120);
        const factor = e.ctrlKey ? Math.exp(-dy * 0.01) : Math.exp(-dy * 0.0015);
        zoomAt(factor, e.clientX - r.left, e.clientY - r.top, false);
        return;
      }
      const dx = e.deltaX === 0 ? e.deltaY : e.deltaX;
      const dy = e.deltaX === 0 ? 0 : e.deltaY;
      started.current = true;
      apply({ x: cam.current.x - dx, y: cam.current.y - dy, s: cam.current.s }, false);
    };
    view.addEventListener('pointerdown', onDown);
    view.addEventListener('pointermove', onMove);
    view.addEventListener('pointerup', onEnd);
    view.addEventListener('pointercancel', onEnd);
    view.addEventListener('click', onClick, true);
    view.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      view.removeEventListener('pointerdown', onDown);
      view.removeEventListener('pointermove', onMove);
      view.removeEventListener('pointerup', onEnd);
      view.removeEventListener('pointercancel', onEnd);
      view.removeEventListener('click', onClick, true);
      view.removeEventListener('wheel', onWheel);
    };
  }, [viewRef, apply, zoomAt]);

  // Keys: Z switches between the two zoom stops, H brings your mat back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      const key = e.key.toLowerCase();
      if (key === 'z') toggleZoom();
      else if (key === 'h') toMyMat();
      else if (key === '-' || key === '_') zoomBy(1 / KEY_STEP);
      else if (key === '+' || key === '=') zoomBy(KEY_STEP);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleZoom, toMyMat, zoomBy]);

  return { zoomedOut, toggleZoom, zoomBy, toMyMat };
}
