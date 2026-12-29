/**
 * What a copy copied: while the copy is hovered or focused, a blue arrow from it to the permanent it copied (`ObjectView.copiedFrom`). The
 * overlay and the geometry are those of the block arrows (`BlockArrows.tsx`).
 */
import type { GameView, ObjectId, ObjectView } from '@commander-arena/engine';
import { useLayoutEffect, useState } from 'react';
import { type Arrow, arrowBetween } from '../panels/arrows';
import { useApp } from '../store-context';
import { boxOf } from './BlockArrows';
import { CAMERA_MOVE_EVENT } from './universe-camera';

export interface CopyPair {
  readonly copy: ObjectId;
  /**
   * The original first, then the permanents that look like it: identical permanents share one tile (`group.ts`), which has the id of
   * one of them only.
   */
  readonly originals: readonly ObjectId[];
}

export function copyPair(view: GameView, hovered: ObjectId | null): CopyPair | null {
  const find = (id: ObjectId | null | undefined): ObjectView | undefined =>
    view.battlefield.find((o) => o.id === id);
  const copy = find(hovered);
  const original = find(copy?.copiedFrom);
  if (copy === undefined || original === undefined) return null;
  const alike = view.battlefield.filter(
    (o) =>
      o.id !== original.id &&
      o.id !== copy.id &&
      o.name === original.name &&
      o.controller === original.controller &&
      o.isToken === original.isToken,
  );
  return { copy: copy.id, originals: [original.id, ...alike.map((o) => o.id)] };
}

function measure(pair: CopyPair | null): Arrow | null {
  if (pair === null) return null;
  const from = boxOf(pair.copy);
  const to = pair.originals.map(boxOf).find((box) => box !== null);
  if (from === null || to === undefined || to === null) return null;
  return arrowBetween(from, to, { bend: 0.12, gap: 4, headSize: 12, minLength: 3 });
}

export function CopyArrow({ view }: { view: GameView }) {
  const hovered = useApp((s) => s.preview.hovered);
  const [arrow, setArrow] = useState<Arrow | null>(null);
  const pair = copyPair(view, hovered);
  const key = pair === null ? '' : `${pair.copy}>${pair.originals.join(',')}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says which pair `pair` is.
  useLayoutEffect(() => {
    const update = () => setArrow(measure(pair));
    update();
    if (key === '') return;
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener(CAMERA_MOVE_EVENT, update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener(CAMERA_MOVE_EVENT, update);
    };
  }, [key]);

  if (key === '' || arrow === null) return null;
  return (
    <svg className="pnl-arrows block-arrows copy-arrow" aria-hidden="true" focusable="false">
      <g className="pnl-arrow">
        <path d={arrow.path} className="pnl-arrow-shaft" />
        <polygon points={arrow.headPoints} className="pnl-arrow-head" />
      </g>
    </svg>
  );
}
