/**
 * The land row: one line of lands side by side. Equal basic lands overlap horizontally, the first in
 * front and each next one behind it showing a strip (`lands.ts` decides the clusters and the sizes). Every land is still a `Tile` of its own, so selecting, targeting,
 * hovering, dragging and tapping for mana work as they did on a flat row.
 */
import type { ObjectView } from '@commander-arena/engine';
import { type CSSProperties, useMemo } from 'react';
import { useBoardCardScale } from '../panels/card-size';
import { HostStack } from './Attached';
import { pileWidth } from './attach';
import { CARD_ASPECT, TILE_HEIGHT } from './card-image';
import { clusterWidth, groupLands, type LandColumn, type LandSpec, layoutLands } from './lands';
import type { RowProps } from './row-shape';
import { Tile } from './Tile';

/** The sizes of the land row for a text size scale: whole cards as tall as every other row's. */
export function landSpec(scale: number): LandSpec {
  return {
    maxTile: Math.round(TILE_HEIGHT * scale),
    aspect: CARD_ASPECT,
  };
}

function LandColumnView({
  column,
  tile,
  width,
  step,
  roles,
  attachments,
}: {
  column: LandColumn;
  tile: number;
  width: number;
  step: number;
} & Pick<RowProps, 'roles' | 'attachments'>) {
  const count = column.objects.length;
  // A land with an Aura is alone in its column, with the Aura behind it, half of it showing at the right.
  const only = column.objects[0];
  const under = count === 1 && only !== undefined ? attachments.get(only.id) : undefined;
  const style = {
    width: under === undefined ? clusterWidth(count, width, step) : pileWidth(width, under.length),
    height: tile,
  } as CSSProperties;
  return (
    <span
      className="board-land-col"
      style={style}
      data-land-group={only?.name}
      data-land-count={count}
    >
      {/* The front card comes first in the document, so it is the one a keyboard user and a test
          reach first; the z-index puts each card over the ones after it. */}
      {column.objects.map((o, i) => (
        <span
          key={o.id}
          className="board-land-slot"
          data-front={i === 0 ? '' : undefined}
          style={{
            left: i * step,
            width: under === undefined ? width : pileWidth(width, under.length),
            height: tile,
            zIndex: count - i,
          }}
        >
          {under === undefined ? (
            <Tile object={o} w={width} h={tile} role={roles.get(o.id)} />
          ) : (
            <HostStack host={o} attachments={under} w={width} h={tile} role={roles.get(o.id)} />
          )}
        </span>
      ))}
      {count > 1 && (
        <span className="board-land-count" aria-hidden="true">
          ×{count}
        </span>
      )}
    </span>
  );
}

export function LandRow({ objects, roles, attachments }: RowProps) {
  const scale = useBoardCardScale();
  const columns = useMemo(
    () => groupLands(objects, (o: ObjectView) => attachments.has(o.id)),
    [objects, attachments],
  );
  const layout = layoutLands(landSpec(scale));
  const style = { '--row-h': `${layout.tile}px` } as CSSProperties;

  return (
    <div
      className={`board-row board-row-land${objects.length === 0 ? ' is-empty' : ''}`}
      style={style}
      data-row="land"
    >
      <div className="board-row-scroll" data-stacked={columns.some((c) => c.objects.length > 1)}>
        {columns.map((column) => (
          <LandColumnView
            key={column.objects[0]?.id ?? column.key}
            column={column}
            tile={layout.tile}
            width={layout.width}
            step={layout.step}
            roles={roles}
            attachments={attachments}
          />
        ))}
      </div>
    </div>
  );
}
