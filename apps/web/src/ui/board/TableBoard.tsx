/**
 * The board of every game (docs/MORE_OPPONENTS_INVESTIGATION.md, "Board plan"): every player's mat
 * on one table the player moves over (`Universe.tsx`), one above the other in a duel, two above and
 * two below with more players; your hand under the table at the bottom left, and the flow cell, a
 * column at the right edge, which holds the turn box, the stack and the decision dock.
 */
import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import { useInteraction } from '../interaction';
import { useApp, useLookedCards } from '../store-context';
import './board.css';
import './table.css';
import { StepBar } from '../panels/StepBar';
import { AttackArrows, attackedSeats } from './AttackArrows';
import { splitAttachments } from './attach';
import { BlockArrows } from './BlockArrows';
import { CommanderPopup } from './CommanderPopup';
import { CopyArrow } from './CopyArrow';
import { exilePlayable } from './exile-play';
import { Field, ROW_ORDER_ME, ROW_ORDER_OPP, zoneContents } from './Field';
import { Hand } from './Hand';
import { useMeasure } from './measure';
import { OtherZonesStrip } from './OtherZonesStrip';
import { PlayerStrip, type ZoneRef } from './PlayerStrip';
import { PairFocusProvider } from './pair-focus';
import { combatRoles } from './resolve';
import { seatTone } from './seat-tone';
import { tableAreas } from './table-areas';
import { opponentLabel } from './table-label';
import { Universe, type UniverseMat } from './Universe';
import { useQuestionZone } from './useQuestionZone';
import { ZoneViewer } from './ZoneViewer';

/** The cards of your hand are 15 percent smaller than the printed size: the table needs the room. */
const HAND_CARD_SCALE = 0.85;

/** `flow` fills the flow cell, a column at the right edge beside the table: the turn box, the decision dock and the stack (`TableGame`). */
export function TableBoard({ flow }: { flow?: ReactNode }) {
  const view = useApp((s) => s.snapshot?.view ?? null);
  const [zone, setZone] = useState<ZoneRef | null>(null);
  // The seat whose commander popup is open.
  const [commanderSeat, setCommanderSeat] = useState<number | null>(null);
  const looked = useLookedCards();
  useQuestionZone(view, zone, setZone);
  const ix = useInteraction();
  const roles = useMemo(
    () => (view === null ? new Map() : combatRoles(view, ix.pendingBlocks)),
    [view, ix.pendingBlocks],
  );
  const attachments = useMemo(() => splitAttachments(view?.battlefield ?? []), [view]);
  const exile = useMemo(
    () => (view === null ? null : exilePlayable(view, ix.clickable)),
    [view, ix.clickable],
  );
  // Your hand and the chips above it are held under the table: the table ends where they begin.
  const fixedRef = useRef<HTMLDivElement>(null);
  const fixedSize = useMeasure(fixedRef);
  if (view === null)
    return <section className="table-board table-empty">No game in progress.</section>;
  const me = view.seats.find((s) => s.id === view.viewer);
  // Every opponent keeps their place for the whole game: one who lost stays as a dimmed, empty mat, so
  // no mat moves to another side of the table (CR 800.4a: what they owned has left the game).
  const opponents = view.seats.filter((s) => s.id !== view.viewer);
  if (me === undefined) return null;
  const areas = tableAreas(opponents.length);
  const open = zone === null ? null : zoneContents(view, zone, looked);
  const myField = (
    <>
      <Field
        view={view}
        seat={me.id}
        order={ROW_ORDER_ME}
        roles={roles}
        attachments={attachments}
        exile={exile}
        onOpenZone={setZone}
      />
      <PlayerStrip view={view} seat={me} onOpenZone={setZone} onOpenCommander={setCommanderSeat} />
    </>
  );
  const acting = view.pending?.onBehalfOf;
  const held = view.seats.find((s) => s.id === acting)?.hand;
  const myHand = (
    <>
      {/* Every step of the turn, above the hand. */}
      <StepBar />
      <OtherZonesStrip view={view} {...(exile ? { exile } : {})} />
      {/* CR 723.4: while choosing for a player they control, the viewer acts from that player's hand. */}
      <Hand
        cards={held ?? me.hand ?? []}
        active={view.activeSeat === me.id}
        cardScale={HAND_CARD_SCALE}
      />
    </>
  );
  // The opponents follow you around the table: above on the left, above on the right, then below
  // on the right. A mat in the row below has its creatures at the top and its strip at the bottom,
  // as yours has; a mat above, the other way round.
  const attacked = attackedSeats(view);
  const mats: UniverseMat[] = [
    ...opponents.map((seat, i): UniverseMat => {
      const below = i === 2;
      const strip = (
        <PlayerStrip
          key="strip"
          view={view}
          seat={seat}
          onOpenZone={setZone}
          label={opponentLabel(view, seat.id)}
          onOpenCommander={setCommanderSeat}
        />
      );
      const field = (
        <Field
          key="field"
          view={view}
          seat={seat.id}
          order={below ? ROW_ORDER_ME : ROW_ORDER_OPP}
          roles={roles}
          attachments={attachments}
        />
      );
      return {
        seat: seat.id,
        tone: seatTone(view, seat.id),
        active: view.activeSeat === seat.id,
        attacked: attacked.has(seat.id),
        col: i === 0 ? 1 : 2,
        row: below ? 2 : 1,
        content: below ? (
          <>
            {field}
            {strip}
          </>
        ) : (
          <>
            {strip}
            {field}
          </>
        ),
      };
    }),
    {
      seat: me.id,
      tone: 'me',
      active: view.activeSeat === me.id,
      attacked: attacked.has(me.id),
      col: 1,
      row: 2,
      // At a table of three no one sits beside you: your mat takes the whole row below.
      wide: opponents.length === 2,
      content: myField,
    },
  ];
  return (
    <PairFocusProvider>
      <section
        className="table-board"
        aria-label="Battlefield"
        data-opponents={opponents.length}
        style={
          {
            gridTemplateAreas: areas.gridTemplateAreas,
            '--me-fixed-h': `${fixedSize?.height ?? 0}px`,
          } as CSSProperties
        }
      >
        <Universe cols={opponents.length === 1 ? 1 : 2} mySeat={me.id} mats={mats} />
        <div className="table-me-fixed" ref={fixedRef}>
          {myHand}
        </div>
        <aside
          className="table-cell table-flow"
          data-testid="table-flow"
          data-turn-panel
          data-covers-table
          aria-label="Turn"
        >
          {flow}
        </aside>
        {commanderSeat !== null && (
          <CommanderPopup
            view={view}
            seatId={commanderSeat}
            onClose={() => setCommanderSeat(null)}
          />
        )}
        <BlockArrows roles={roles} />
        <AttackArrows view={view} />
        <CopyArrow view={view} />
        {open !== null && (
          <ZoneViewer
            title={open.title}
            objects={open.objects}
            {...(open.others === undefined ? {} : { others: open.others })}
            {...(open.othersMark === undefined ? {} : { othersMark: open.othersMark })}
            {...(open.markOwners === true ? { markOwners: true } : {})}
            onClose={() => setZone(null)}
          />
        )}
      </section>
    </PairFocusProvider>
  );
}
