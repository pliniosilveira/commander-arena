/** A player's side of the table: the field of one seat, and what a zone of it opens (SPEC 10, A19). */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { useMemo, useRef } from 'react';
import type { LookedCard } from '../../game/looked-cards';
import { useDropZone } from '../dnd/DragProvider';
import './board.css';
import { lookTakeRevealed, pickerCards } from '../decisions/cards-picker';
import { areaClass, battlefieldLabel } from './active-area';
import type { Attachments } from './attach';
import { BackRow } from './BackRow';
import { combatOrder, keptOrder } from './combat-order';
import { heldRow, useDeparting } from './departing';
import { ExilePlayStrip } from './ExilePlayStrip';
import type { ExilePlayable } from './exile-play';
import type { ZoneRef } from './PlayerStrip';
import { BattlefieldRow } from './Row';
import { type combatRoles, type RowKind, rowKindOf, seatLabel } from './resolve';
import { questionTitle } from './target-zone';
import { Zone } from './Zone';

/** The two lines of a battlefield: the creatures, and the back line (lands, then other permanents). */
export type FieldLine = 'creature' | 'back';
export const ROW_ORDER_ME: readonly FieldLine[] = ['creature', 'back'];
// Mirrored: the creatures of both players meet in the middle.
export const ROW_ORDER_OPP: readonly FieldLine[] = ['back', 'creature'];

export function Field({
  view,
  seat,
  order,
  roles,
  attachments,
  exile,
  onOpenZone,
}: {
  view: GameView;
  seat: number;
  order: readonly FieldLine[];
  roles: ReturnType<typeof combatRoles>;
  attachments: Attachments;
  exile?: ExilePlayable | null;
  /** Opens a zone of the viewer's own field (the exile pile from the "Play from exile" button). */
  onOpenZone?: (zone: ZoneRef) => void;
}) {
  // An attachment is drawn under its host, which may belong to the other player (an Aura you
  // control on their creature), so it never gets a tile of its own here.
  const mine = useMemo(
    () => view.battlefield.filter((o) => o.controller === seat && !attachments.attached.has(o.id)),
    [view, seat, attachments],
  );
  // The order the last declared blocks gave this player's creatures, by object id.
  const kept = useRef<readonly string[]>([]);
  // Only your own battlefield takes drops (play a card, take an attacker back).
  const zone = useDropZone({ kind: 'battlefield' });
  const byKind = (kind: RowKind): readonly ObjectView[] => {
    const row = mine.filter((o) => rowKindOf(o) === kind);
    if (kind !== 'creature') return row;
    // Blockers beside the attackers they block, once the blocks are declared (issue 19); after the
    // combat they stay where it put them.
    const before = keptOrder(row, kept.current);
    const ordered = combatOrder(before, roles);
    if (ordered !== before) kept.current = ordered.map((o) => o.id);
    return ordered;
  };
  // A card that died or was exiled keeps its slot while its animation plays (`departing.ts`).
  const departing = useDeparting();
  const drawn = useRef<Record<RowKind, readonly ObjectView[]>>({
    creature: [],
    land: [],
    other: [],
  });
  const held = (kind: RowKind): readonly ObjectView[] => {
    const row = heldRow(drawn.current[kind], byKind(kind), departing);
    drawn.current[kind] = row;
    return row;
  };
  const creatures = held('creature');
  return (
    <section
      className={`board-field ${seat === view.viewer ? 'board-field-me' : 'board-field-opp'} ${areaClass(view, seat)}`}
      data-field-seat={seat}
      data-active-area={view.activeSeat === seat}
      aria-label={battlefieldLabel(view, seat)}
      {...(seat === view.viewer ? zone.props : {})}
    >
      {/* The two lines of cards, toward the middle of the table (`board.css`). */}
      <div className="board-field-track">
        {order.map((line) =>
          line === 'creature' ? (
            // Issue 786: the creatures zone is always shown, at its minimum size when empty.
            <Zone key={line} name="Creatures" className="board-zone-creatures">
              <BattlefieldRow
                kind="creature"
                objects={creatures}
                roles={roles}
                attachments={attachments.byHost}
              />
            </Zone>
          ) : (
            <BackRow
              key={line}
              lands={held('land')}
              others={held('other')}
              roles={roles}
              attachments={attachments.byHost}
              above={order[0] === 'back'}
            />
          ),
        )}
      </div>
      {/* The cards the viewer may play from exile, over the right side of their own battlefield, apart from the emblems at the left (issue 49). */}
      {seat === view.viewer && onOpenZone !== undefined && (
        <ExilePlayStrip
          view={view}
          onOpenZone={onOpenZone}
          {...(exile ? { playable: exile } : {})}
        />
      )}
    </section>
  );
}

export interface ZoneContents {
  readonly title: string;
  readonly objects: ObjectView[];
  /** Cards looked at that cannot be taken (shown beside the ones that can). */
  readonly others?: readonly LookedCard[];
  /** What the cards of `others` are marked with (default: "Cannot be taken"). */
  readonly othersMark?: string;
  /** Mark each card with its owner (the list holds the cards of several players). */
  readonly markOwners?: boolean;
}

export function zoneContents(
  view: GameView,
  zone: ZoneRef,
  looked: readonly LookedCard[],
): ZoneContents {
  // The cards of a question: a library search (the matching cards the engine shows the searcher, the library itself is hidden) or the cards looked at or revealed from the top.
  if (zone.kind === 'cards') {
    const pending = view.pending;
    if (pending?.kind !== 'chooseCards') return { title: 'Cards', objects: [] };
    const objects = [...pickerCards(view, pending)];
    // D-216: the second pile of a split: the card already chosen for the hand is shown, marked, with the ones still to place.
    if (pending.purpose === 'lookSplit') {
      return {
        title: 'Cards looked at',
        objects,
        others: looked,
        othersMark: 'Already put into your hand',
      };
    }
    if (pending.purpose !== 'lookTake') return { title: questionTitle(pending, view), objects };
    return {
      title: lookTakeRevealed(pending) ? 'Cards revealed' : 'Cards looked at',
      objects,
      others: looked,
    };
  }
  // #467: the graveyards that hold a legal target of the targets question, in seat order.
  if (zone.kind === 'graveyards') {
    const pending = view.pending;
    const legal = new Set(
      pending?.kind === 'targets'
        ? pending.specs.flatMap((sp) =>
            sp.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
          )
        : [],
    );
    const objects = view.seats
      .filter((s) => s.graveyard.some((o) => legal.has(o.id)))
      .flatMap((s) => [...s.graveyard]);
    return { title: 'Graveyards', objects, markOwners: true };
  }
  if (zone.kind === 'exile') {
    // Exile is one shared zone in the engine; the board lists it per owner.
    return {
      title: `${seatLabel(view, zone.seat)} exile`,
      objects: view.exile.filter((o) => o.owner === zone.seat || zone.also?.includes(o.id)),
    };
  }
  // D-234 (CR 702.26): the permanents that are phased out: treated as though they do not exist, but listed here.
  if (zone.kind === 'phased') return { title: 'Phased out', objects: [...(view.phasedOut ?? [])] };
  const seat = view.seats.find((s) => s.id === zone.seat);
  const who = seatLabel(view, zone.seat);
  if (zone.kind === 'graveyard')
    return { title: `${who} graveyard`, objects: [...(seat?.graveyard ?? [])] };
  return { title: `${who} command zone`, objects: [...(seat?.command ?? [])] };
}
