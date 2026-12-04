/**
 * One battlefield row (A19): tiles at their own size and three or more equal permanents grouped.
 * A row never shrinks its cards: it wraps into more lines, and the mat grows (`universe-fit.ts`).
 */
import type { ObjectView } from '@commander-arena/engine';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useInteraction } from '../interaction';
import { useTextScale } from '../panels/text-size';
import { HostStack } from './Attached';
import { CARD_TOP_ASPECT, cardTopHeight } from './card-top';
import { LandRow } from './LandRow';
import { layoutRow, type RowSpec } from './layout';
import { type CombatRole, type RowKind, roleKey } from './resolve';
import type { RowProps } from './row-shape';
import { stackShape } from './stack-shape';
import { Tile } from './Tile';
import { fixedFrame } from './universe-camera';

/**
 * Tile proportions per row: how tall at most and how wide relative to height. Every tile has the
 * shape of the top of a card cut under its type line (`card-top.ts`), wider than tall.
 */
const ROW_SHAPE: Readonly<Record<RowKind, { maxH: number; aspect: number }>> = {
  // D-240 (issue 137): the largest tiles are a quarter bigger than they were (108, 84 and 70 before).
  creature: { maxH: 136, aspect: CARD_TOP_ASPECT },
  other: { maxH: 88, aspect: CARD_TOP_ASPECT },
  land: { maxH: 88, aspect: CARD_TOP_ASPECT },
};

/** The size of the tiles of a row; the text size setting (`scale`) grows them. */
export function rowSpec(kind: RowKind, scale = 1): RowSpec {
  const shape = ROW_SHAPE[kind];
  const tileH = Math.round(shape.maxH * scale);
  return { tileH, tileW: Math.round(tileH * shape.aspect) };
}

function GroupTile({
  objects,
  w,
  h,
  roles,
}: {
  objects: readonly ObjectView[];
  w: number;
  h: number;
  roles: ReadonlyMap<string, CombatRole>;
}) {
  const scale = useTextScale();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  const open = hovered || pinned;
  const first = objects[0];
  const ix = useInteraction();
  // While the game asks for some of them, a click on the pile answers with one member: it then
  // differs from the rest (selected), leaves the pile, and the next click takes the next one.
  const pick = first !== undefined && ix.clickable.has(first.id) ? first.id : null;
  const popW = Math.round(96 * scale);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || el === null) return;
    const rect = el.getBoundingClientRect();
    // While the camera has moved the table, a fixed box is placed from the table and drawn at its
    // scale (`universe-camera.ts`). At home `frame` is the window and `scale` 1.
    const frame = fixedFrame(el);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 8 - 384 * frame.scale));
    setPos(
      rect.top > window.innerHeight / 2
        ? {
            left: (left - frame.left) / frame.scale,
            bottom: (frame.bottom - rect.top - 4) / frame.scale,
          }
        : {
            left: (left - frame.left) / frame.scale,
            top: (rect.bottom - 4 - frame.top) / frame.scale,
          },
    );
  }, [open]);

  useEffect(() => {
    if (!pinned) return;
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return;
      setPinned(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pinned]);

  if (first === undefined) return null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover only widens what the button shows
    <span
      className="board-group"
      // The cards behind the front one stand beside the tile: the group keeps that room clear.
      style={{ marginRight: stackShape(objects.length).extraW }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Tile
        object={first}
        w={w}
        h={h}
        count={objects.length}
        role={roles.get(first.id)}
        onActivate={() => (pick === null ? setPinned((p) => !p) : ix.onObject(pick))}
      />
      {open && (
        <fieldset
          className="board-group-pop"
          style={pos}
          aria-label={first.isToken ? `${first.name} tokens` : `Every ${first.name}`}
        >
          {objects.map((o) => (
            <Tile key={o.id} object={o} w={popW} h={cardTopHeight(popW)} role={roles.get(o.id)} />
          ))}
        </fieldset>
      )}
    </span>
  );
}

function PlainRow({ kind, objects, roles, attachments }: RowProps) {
  const ix = useInteraction();
  const spec = rowSpec(kind, useTextScale());
  // Permanents that differ in what the player acts on must not hide inside one group.
  const extraKey = useCallback(
    (o: ObjectView) =>
      `${ix.clickable.has(o.id)}|${ix.selected.has(o.id)}|${ix.badge(o.id) ?? ''}|${roleKey(
        roles.get(o.id),
      )}`,
    [ix, roles],
  );
  const layout = layoutRow(objects, extraKey);
  // The tile keeps the shape of the card's top, so the card is cut at the same line.
  const tileH = Math.min(spec.tileH, cardTopHeight(spec.tileW));
  const style = { '--row-h': `${spec.tileH}px` } as CSSProperties;

  return (
    <div
      className={`board-row board-row-${kind}${objects.length === 0 ? ' is-empty' : ''}`}
      style={style}
      data-row={kind}
    >
      <div className="board-row-scroll" data-grouped={layout.grouped}>
        {layout.entries.map((e) => {
          if (e.kind === 'group') {
            return (
              <GroupTile key={e.key} objects={e.objects} w={spec.tileW} h={tileH} roles={roles} />
            );
          }
          const under = attachments.get(e.object.id);
          return under === undefined ? (
            <Tile
              key={e.object.id}
              object={e.object}
              w={spec.tileW}
              h={tileH}
              role={roles.get(e.object.id)}
            />
          ) : (
            <HostStack
              key={e.object.id}
              host={e.object}
              attachments={under}
              w={spec.tileW}
              h={tileH}
              role={roles.get(e.object.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

/** One battlefield row: the land row stacks equal lands in columns (`LandRow.tsx`), the others lay tiles in a line. */
export function BattlefieldRow(props: RowProps) {
  return props.kind === 'land' ? <LandRow {...props} /> : <PlainRow {...props} />;
}
