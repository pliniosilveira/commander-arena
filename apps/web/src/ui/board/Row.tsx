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
import { useBoardCardScale } from '../panels/card-size';
import { HostStack } from './Attached';
import { CARD_ASPECT, cardHeight, TILE_HEIGHT } from './card-image';
import { useDeparting } from './departing';
import { LandRow } from './LandRow';
import { layoutRow, type RowSpec } from './layout';
import { type CombatRole, roleKey } from './resolve';
import type { RowProps } from './row-shape';
import { stackShape } from './stack-shape';
import { Tile } from './Tile';
import { fixedFrame } from './universe-camera';

/** The size of the tiles of a row; the text and card size settings (`scale`) grow them. */
export function rowSpec(scale = 1): RowSpec {
  const tileH = Math.round(TILE_HEIGHT * scale);
  return { tileH, tileW: Math.round(tileH * CARD_ASPECT) };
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
  const scale = useBoardCardScale();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  const open = hovered || pinned;
  // A member that just died is not the face of the pile while its ghost plays.
  const departing = useDeparting();
  const live = objects.filter((o) => !departing.has(o.id));
  const first = live[0] ?? objects[0];
  const ix = useInteraction();
  // While the game asks for some of them, a click on the pile answers with one member: it then
  // differs from the rest (selected), leaves the pile, and the next click takes the next one.
  const pick = first !== undefined && ix.clickable.has(first.id) ? first.id : null;
  const popW = Math.round(96 * scale);

  // The member list stands beside the pile, never over it: it is placed from the pile as it is now and
  // follows it while open. A pile that moves after the list opened (the board lays out again as a combat
  // begins, slowly on a loaded machine) would else leave the list over its own tile, and the list keeps
  // the pointer, so it never closes: a click on that tile waits for it forever.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || el === null) return;
    let frame = 0;
    let placed = '';
    const place = () => {
      const rect = el.getBoundingClientRect();
      // While the camera has moved the table, a fixed box is placed from the table and drawn at its
      // scale (`universe-camera.ts`). At home `frame` is the window and `scale` 1.
      const around = fixedFrame(el);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 8 - 384 * around.scale));
      const next: CSSProperties =
        rect.top > window.innerHeight / 2
          ? {
              left: (left - around.left) / around.scale,
              bottom: (around.bottom - rect.top - 4) / around.scale,
            }
          : {
              left: (left - around.left) / around.scale,
              top: (rect.bottom - 4 - around.top) / around.scale,
            };
      const key = JSON.stringify(next);
      if (key !== placed) {
        placed = key;
        setPos(next);
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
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
      ref={ref}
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
        count={live.length || objects.length}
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
            <Tile key={o.id} object={o} w={popW} h={cardHeight(popW)} role={roles.get(o.id)} />
          ))}
        </fieldset>
      )}
    </span>
  );
}

function PlainRow({ kind, objects, roles, attachments }: RowProps) {
  const ix = useInteraction();
  const spec = rowSpec(useBoardCardScale());
  // Permanents that differ in what the player acts on must not hide inside one group.
  const extraKey = useCallback(
    (o: ObjectView) =>
      `${ix.clickable.has(o.id)}|${ix.selected.has(o.id)}|${ix.badge(o.id) ?? ''}|${roleKey(
        roles.get(o.id),
      )}`,
    [ix, roles],
  );
  const layout = layoutRow(objects, extraKey);
  const tileH = spec.tileH;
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
