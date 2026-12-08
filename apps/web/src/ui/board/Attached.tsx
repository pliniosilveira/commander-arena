/**
 * A permanent with Auras and Equipment attached (CR 301.5, 303.4): the host's tile, and behind it
 * one card per attachment, each a little higher than the one in front of it, so the top of every
 * attachment (its printed title and the top of its art) shows above the host, as cards laid over
 * each other on a table. An attachment is hovered and clicked like any tile (an Equipment's click
 * opens its Equip ability), and clicking the host is unchanged: it targets or selects the host.
 */
import type { ObjectView } from '@commander-arena/engine';
import type { CSSProperties } from 'react';
import { useDraggable } from '../dnd/DragProvider';
import { useInteraction } from '../interaction';
import { Art } from './art';
import { peekHeight, pileHeight } from './attach';
import { showsCardImage } from './card-image';
import { useHoverPreview } from './hover';
import { bandBackground, type CombatRole } from './resolve';
import { Tile } from './Tile';

function AttachCard({
  object: o,
  host,
  top,
  z,
  height,
  origin,
}: {
  object: ObjectView;
  host: ObjectView;
  top: number;
  z: number;
  height: number;
  /** The host tile's centre, from this card's top left: a tapped pile turns about it as one (issue 837). */
  origin: string;
}) {
  const hover = useHoverPreview(o.id);
  const ix = useInteraction();
  // An Equipment is carried like its tile: dropped on a creature it starts Equip.
  const drag = useDraggable(o.id, 'permanent', o.name);
  const clickable = ix.clickable.has(o.id);
  const selected = ix.selected.has(o.id);
  const dimmed = ix.dimOthers && !clickable && !selected;
  const badge = ix.badge(o.id);
  // The printed card (`card-image.ts`), or its art when it is face down.
  const printed = showsCardImage(o);
  const classes = [
    'board-attach',
    o.subtypes.includes('Aura') ? 'board-attach-aura' : 'board-attach-gear',
    clickable ? 'is-clickable' : '',
    selected ? 'is-selected' : '',
    dimmed ? 'is-dimmed' : '',
    drag.dragging ? 'is-dragging' : '',
    o.support === 'unsupported' ? 'is-unsupported' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={classes}
      data-object-id={o.id}
      data-attached-to={host.id}
      aria-label={`${o.name}, attached to ${host.name}`}
      aria-pressed={selected}
      tabIndex={clickable ? 0 : -1}
      title={`${o.name}, attached to ${host.name}`}
      style={{ top, height, zIndex: z, transformOrigin: origin }}
      draggable={drag.draggable}
      onDragStart={drag.onDragStart}
      onDragEnd={drag.onDragEnd}
      onClick={() => {
        if (clickable) ix.onObject(o.id);
      }}
      {...hover}
    >
      <Art
        name={o.name}
        isToken={o.isToken}
        owner={o.owner}
        {...(o.tokenDefinition === undefined ? {} : { tokenDefinition: o.tokenDefinition })}
        version={printed ? 'normal' : 'art_crop'}
        className={printed ? 'board-attach-art board-attach-card' : 'board-attach-art'}
      />
      <span className="board-attach-band" style={{ background: bandBackground(o.colors) }} />
      <span className="board-attach-name">{o.name}</span>
      {badge !== null && <span className="board-attach-badge">{badge}</span>}
    </button>
  );
}

export function HostStack({
  host,
  attachments,
  w,
  h,
  role,
}: {
  host: ObjectView;
  attachments: readonly ObjectView[];
  w: number;
  h: number;
  role?: CombatRole | undefined;
}) {
  const peek = peekHeight(h);
  const above = attachments.length * peek;
  const style = {
    '--w': `${w}px`,
    '--h': `${h}px`,
    width: w,
    height: pileHeight(h, attachments.length),
  } as CSSProperties;
  return (
    // Issue 837: a tapped host is tilted (`.board-tile.is-tapped`); its attachments tilt with it, about the host's centre, so the
    // pile turns as one and no straight card sticks out from under the tilted one.
    <span
      className={host.tapped ? 'board-stack is-tapped' : 'board-stack'}
      style={style}
      data-host-id={host.id}
    >
      {/* The host comes first, for the keyboard and the reader; the z-index lays it over the pile. */}
      <span className="board-stack-host" style={{ top: above, zIndex: attachments.length + 1 }}>
        <Tile object={host} w={w} h={h} role={role} />
      </span>
      {/* The oldest attachment stands highest; each newer one lies over it. */}
      {attachments.map((a, i) => (
        <AttachCard
          key={a.id}
          object={a}
          host={host}
          top={i * peek}
          z={i + 1}
          // Each card reaches under the next one, so the pile reads as cards, not as bars.
          height={peek + Math.min(h, Math.round(peek * 0.6))}
          origin={`${w / 2}px ${above - i * peek + h / 2}px`}
        />
      ))}
    </span>
  );
}
