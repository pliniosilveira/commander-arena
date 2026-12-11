/**
 * The library, the graveyard and the exile of a player as piles of cards in their strip, each in an
 * outlined zone with its name, as on a printed playmat. The three always have their place, empty
 * ones as the back of a card (as the library), so the column of a mat does not move when a card comes or goes; running
 * out of the library matters (CR 704.5b). The library is a face-down pile (its top card
 * face up while the player may look at it, CR 401.5); the graveyard and the exile show their newest
 * card face up (a card exiled face down shows its back, CR 406.3), and a click opens the zone. A pile
 * is thicker the more cards it holds, and its count is on it.
 */
import type { GameView, ObjectView, SeatView } from '@commander-arena/engine';
import type { CSSProperties } from 'react';
import { midPossessiveOf } from '../../game/seat-name';
import { useInteraction } from '../interaction';
import { Art } from './art';
import { CostDisplay } from './CardFace';
import { exilePlayable } from './exile-play';
import { useHoverPreview } from './hover';
import { opponentLabel } from './table-label';
import { Zone } from './Zone';
import type { ZoneRef } from './zone-ref';

/** How many cards make one more edge of a pile, and the most edges drawn. */
const CARDS_PER_EDGE = 8;
const MAX_EDGES = 5;

/** The edges under a pile of `count` cards: one for a few cards, up to five for a full library. */
export function pileEdges(count: number): number {
  if (count <= 1) return 0;
  return Math.min(MAX_EDGES, Math.ceil(count / CARDS_PER_EDGE));
}

const pileStyle = (count: number): CSSProperties =>
  ({ '--pile-edges': pileEdges(count) }) as CSSProperties;

/** A card shown face down: a hidden card, or one exiled face down. */
const isHidden = (o: ObjectView): boolean =>
  o.faceDown === true || o.foretold === true || o.exiledFaceDown === true;

/** The face of the card on top of a pile: its picture, or its back when it is hidden. */
function TopFace({ object }: { object: ObjectView }) {
  if (isHidden(object)) return <span className="board-pile-back" aria-hidden="true" />;
  return (
    <>
      <span className="board-pile-name" aria-hidden="true">
        {object.name}
      </span>
      <Art
        name={object.name}
        isToken={object.isToken}
        version="normal"
        className="board-pile-img"
        owner={object.owner}
        {...(object.tokenDefinition === undefined
          ? {}
          : { tokenDefinition: object.tokenDefinition })}
      />
    </>
  );
}

function Count({ count }: { count: number }) {
  return (
    <b className="board-pile-count" aria-hidden="true">
      {count}
    </b>
  );
}

/** The library: a face-down pile, or its top card face up while its player may look at it. */
function LibraryPile({ seat, view }: { seat: SeatView; view: GameView }) {
  const count = seat.libraryCount;
  if (seat.libraryTop !== undefined) {
    return <LibraryTopPile top={seat.libraryTop} count={count} seat={seat} view={view} />;
  }
  return (
    <span
      className={`board-pile${count === 0 ? ' is-empty' : ''}`}
      style={pileStyle(count)}
      role="img"
      aria-label={`Library, ${count} cards`}
      title={`Cards in library: ${count}`}
    >
      {count > 0 && <span className="board-pile-back" aria-hidden="true" />}
      <Count count={count} />
    </span>
  );
}

function LibraryTopPile({
  top,
  count,
  seat,
  view,
}: {
  top: ObjectView;
  count: number;
  seat: SeatView;
  view: GameView;
}) {
  const hover = useHoverPreview(top.id);
  const ix = useInteraction();
  // D-151 (CR 601.3): a permission to cast the top card of the library makes it clickable, like a card of the hand.
  const clickable = ix.clickable.has(top.id);
  const badge = ix.badge(top.id);
  const owner = midPossessiveOf(seat.id, view.viewer, view.seats.length);
  return (
    <button
      type="button"
      className={`board-pile board-top-card${clickable ? ' is-clickable' : ''}`}
      style={pileStyle(count)}
      data-library-top={top.id}
      data-object-id={top.id}
      aria-label={`Top card of ${owner} library: ${top.name}${clickable ? (top.types.includes('land') ? ', can be played' : ', can be cast') : ''}`}
      title={`Top card of ${owner} library: ${top.name} (${count} cards)`}
      onClick={() => {
        if (clickable) ix.onObject(top.id);
      }}
      {...hover}
    >
      <TopFace object={top} />
      <span className="board-pile-cost">
        <CostDisplay object={top} />
      </span>
      <Count count={count} />
      {badge !== null && <span className="board-ibadge">{badge}</span>}
    </button>
  );
}

interface OpenPileProps {
  readonly cards: readonly ObjectView[];
  readonly label: string;
  readonly onOpen: () => void;
  /** Something in this pile may be cast or played now: the pile is outlined. */
  readonly playable?: boolean;
}

/** The graveyard or the exile: the newest card face up; a click opens the zone. */
function OpenPile(props: OpenPileProps) {
  const top = props.cards.at(-1);
  return top === undefined || isHidden(top) ? (
    <PileButton {...props} top={top} hover={{}} />
  ) : (
    <HoveredPile {...props} top={top} />
  );
}

/** A pile whose top card shows in the preview while the pointer is on it. */
function HoveredPile(props: OpenPileProps & { top: ObjectView }) {
  const hover = useHoverPreview(props.top.id);
  return <PileButton {...props} hover={hover} />;
}

function PileButton({
  cards,
  label,
  onOpen,
  top,
  hover,
  playable = false,
}: OpenPileProps & { top: ObjectView | undefined; hover: object }) {
  return (
    <button
      type="button"
      className={`board-pile board-zone-btn${playable ? ' has-playable' : ''}`}
      style={pileStyle(cards.length)}
      aria-label={label}
      onClick={onOpen}
      {...hover}
    >
      {/* An empty zone shows the back of a card, like the library. */}
      {top === undefined ? (
        <span className="board-pile-back" aria-hidden="true" />
      ) : (
        <TopFace object={top} />
      )}
      <Count count={cards.length} />
    </button>
  );
}

/** The piles of one player, in the order of a playmat: library, graveyard, then exile. */
export function ZonePiles({
  view,
  seat,
  onOpenZone,
}: {
  view: GameView;
  seat: SeatView;
  onOpenZone: (zone: ZoneRef) => void;
}) {
  const who = opponentLabel(view, seat.id);
  const graveyard = seat.graveyard;
  const exile = view.exile.filter((o) => o.owner === seat.id);
  const ix = useInteraction();
  // The viewer's own exile pile is outlined while a card in exile may be cast or played (the button over the battlefield opens it).
  const playsFromExile =
    seat.id === view.viewer && exilePlayable(view, ix.clickable).cards.length > 0;
  return (
    <div className="board-piles" data-piles-seat={seat.id}>
      <Zone name="Library" className="board-pile-zone">
        <LibraryPile seat={seat} view={view} />
      </Zone>
      <div className="board-pile-pair">
        <Zone name="Graveyard" className="board-pile-zone">
          <OpenPile
            cards={graveyard}
            label={`Open ${who} graveyard, ${graveyard.length} cards`}
            onOpen={() => onOpenZone({ kind: 'graveyard', seat: seat.id })}
          />
        </Zone>
        <Zone name="Exile" className="board-pile-zone board-exile">
          <OpenPile
            cards={exile}
            label={`Open ${who} exile, ${exile.length} cards`}
            playable={playsFromExile}
            onOpen={() => onOpenZone({ kind: 'exile', seat: seat.id })}
          />
        </Zone>
      </div>
    </div>
  );
}
