/**
 * A player's strip: life, counts, the player's cards (commander damage taken, counters, designations, emblems), the
 * command zone with the commander tax, then the library, graveyard and exile piles: the zones that are not the battlefield.
 */
import './commander.css';
import type { GameView, ObjectView, SeatId, SeatView } from '@commander-arena/engine';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from 'react';
import { restrictionWords, riderWords } from '../../game/angels-text';
import { companionId, companionState } from '../../game/companion';
import {
  customSeatName,
  ownSeatLabel,
  seatNamesVersion,
  setSeatName,
  startPossessiveOf,
  subscribeSeatNames,
} from '../../game/seat-name';
import { useAccountName } from '../account-context';
import { shownCost } from '../decisions/cast-cost';
import { useDraggable, useDropZone } from '../dnd/DragProvider';
import { useInteraction } from '../interaction';
import { ManaCost, ManaSymbol } from '../mana';
import { useBoardCardScale } from '../panels/card-size';
import { areaClass } from './active-area';
import { Art } from './art';
import { ClaudeBadge } from './ClaudeBadge';
import { HandBacks } from './Hand';
import { useHoverPreview } from './hover';
import { PlayerCards } from './PlayerCards';
import { rowSpec } from './Row';
import {
  bandBackground,
  type CommanderCasts,
  commanderCasts,
  commandersOf,
  seatLabel,
} from './resolve';
import { Zone } from './Zone';
import { ZonePiles } from './ZonePiles';
import type { ZoneRef } from './zone-ref';

/** The public data of a revealed companion (the engine's `CompanionView` is not exported by name). */
type CompanionView = NonNullable<SeatView['companion']>;

export {
  BLESSING_TITLE,
  dungeonTitle,
  ENERGY_TITLE,
  EXPERIENCE_TITLE,
  INITIATIVE_TITLE,
  MONARCH_TITLE,
  POISON_TITLE,
  ringTitle,
  SPEED_TITLE,
} from './PlayerCards';
export type { ZoneRef } from './zone-ref';

const POOL_ORDER = ['W', 'U', 'B', 'R', 'G', 'C'] as const;

/** The tooltip of marked mana: what it may be spent on, and what it does when it is (CR 106.6, D-149, D-151). */
function poolTitle(m: SeatView['manaPool'][number]): string | undefined {
  const parts = [
    ...(m.restriction === null ? [] : [restrictionWords(m.restriction)]),
    ...(m.rider === undefined ? [] : [riderWords(m.rider)]),
  ];
  return parts.length === 0 ? undefined : parts.join('. ');
}

/**
 * The mana a player has now, as symbols in the order W, U, B, R, G, C; nothing when the pool is empty. Mana with a restriction on how
 * it may be spent (CR 106.6, D-149: "Spend this mana only to cast an Angel spell") is drawn after the free mana, outlined, with
 * what it can pay for in its tooltip: the pool is public, so the restriction is always shown.
 */
export function ManaPool({ pool }: { pool: SeatView['manaPool'] }) {
  if (pool.length === 0) return null;
  // D-151 (CR 106.6): mana that carries a rider ("If that mana is spent on a Dragon creature spell, it gains haste") is outlined too.
  const marked = (m: SeatView['manaPool'][number]) =>
    m.restriction !== null || m.rider !== undefined;
  const free = pool.filter((m) => !marked(m));
  const restricted = pool.filter(marked);
  const symbolsOf = (list: SeatView['manaPool']) =>
    POOL_ORDER.flatMap((color) => list.filter((m) => m.color === color).map(() => color));
  const symbols = [...symbolsOf(free), ...symbolsOf(restricted)];
  return (
    <span
      className="board-count-item board-pool"
      title="Mana pool"
      data-pool={symbols.join('')}
      {...(restricted.length === 0
        ? {}
        : { 'data-pool-restricted': symbolsOf(restricted).join('') })}
    >
      <span className="board-stat-label">Pool</span>
      <span className="board-pool-symbols">
        {symbolsOf(free).map((color, i) => (
          // The same color can repeat ({R}{R}), so the position is the only stable key.
          // biome-ignore lint/suspicious/noArrayIndexKey: positional list of symbols
          <ManaSymbol key={i} symbol={color} />
        ))}
        {restricted.map((m, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: positional list of symbols
            key={`r${i}`}
            className="board-pool-restricted"
            title={poolTitle(m)}
          >
            <ManaSymbol symbol={m.color} />
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * A commander of a strip: the chip (the card's picture) casts it when it can be cast (a click, or a
 * drag onto the battlefield). The tax beside it opens the commander popup.
 */
/** A commander in the command zone: the card, which can be cast from there. */
function CommanderChip({ object }: { object: ObjectView }) {
  const hover = useHoverPreview(object.id);
  const ix = useInteraction();
  const drag = useDraggable(object.id, 'card', object.name);
  const clickable = ix.clickable.has(object.id);
  const selected = ix.selected.has(object.id);
  const badge = ix.badge(object.id);
  const draggable = drag.draggable;
  return (
    <div
      className={`board-cmdr cmdr-chip${clickable ? ' is-clickable' : ''}${selected ? ' is-selected' : ''}${
        draggable && drag.dragging ? ' is-dragging' : ''
      }`}
      data-commander-chip={object.owner}
    >
      <button
        type="button"
        className="cmdr-chip-main"
        draggable={draggable}
        {...(draggable ? { onDragStart: drag.onDragStart, onDragEnd: drag.onDragEnd } : {})}
        data-object-id={object.id}
        aria-label={`Commander ${object.name}${clickable ? ', can be cast' : ''}`}
        aria-pressed={selected}
        title={object.name}
        onClick={() => {
          if (clickable) ix.onObject(object.id);
        }}
        {...hover}
      >
        {/* The card alone: its picture shows the name and the cost; the name shows while the
            picture loads, and if it cannot. */}
        <span className="board-cmdr-card">
          <span className="board-cmdr-card-name" aria-hidden="true">
            {object.name}
          </span>
          <Art
            name={object.name}
            isToken={object.isToken}
            version="normal"
            className="board-cmdr-art"
            owner={object.owner}
          />
        </span>
        {badge !== null && <span className="board-ibadge">{badge}</span>}
      </button>
    </div>
  );
}

/** The cost of a cast from the command zone: the printed cost with the tax added to its generic part. */
function withTax(cost: readonly string[], tax: number): readonly string[] {
  if (tax === 0) return cost;
  const generic = cost.findIndex((symbol) => /^\d+$/.test(symbol));
  if (generic === -1) return [String(tax), ...cost];
  return cost.map((symbol, i) => (i === generic ? String(Number(symbol) + tax) : symbol));
}

/**
 * Beside the commander, under the info button: how many times it was cast from the command zone and
 * what casting it from there costs now (CR 903.8), wherever the card is. In the zone the cost is the
 * engine's (`castCost`: the tax and any reduction); elsewhere it is the printed cost plus the tax.
 */
function CommanderStats({
  object,
  here,
  casts,
}: {
  object: ObjectView;
  here: boolean;
  casts: CommanderCasts | undefined;
}) {
  const times =
    casts === undefined || casts.casts === null
      ? null
      : `${casts.casts} ${casts.casts === 1 ? 'time' : 'times'}`;
  const cost = here ? shownCost(object) : withTax(object.manaCost ?? [], casts?.tax ?? 0);
  const life = casts !== undefined && casts.taxLife > 0 ? `+${casts.taxLife} life` : null;
  return (
    <span
      className="board-cmdr-stats"
      data-cmdr-casts={casts?.casts ?? ''}
      data-cmdr-tax={casts?.tax ?? 0}
      title={`${object.name}: cast ${times ?? 'from the command zone'}${
        casts !== undefined && casts.tax > 0 ? `, commander tax +${casts.tax}` : ''
      }${life === null ? '' : `, commander tax ${life}`}`}
    >
      {times !== null && (
        <>
          <span className="board-cmdr-stat-label">Cast:</span>
          <span className="board-cmdr-stat-value">{times}</span>
        </>
      )}
      <span className="board-cmdr-stat-label">Cost:</span>
      {cost !== null && cost.length > 0 && <ManaCost cost={cost} />}
      {life !== null && <span className="board-cmdr-stat-value">{life}</span>}
    </span>
  );
}

/**
 * A seat's companion (SPEC 5.8, CR 702.139), public: a small chip with its name, the state it is in ("Companion" while it is outside the game, "Used" once it was
 * brought) and the hover preview of any card. Bringing it into the hand is a button of the action bar, offered only when the engine offers it.
 */
function CompanionChip({
  seat,
  companion,
  owner,
}: {
  seat: number;
  companion: CompanionView;
  /** Whose companion it is, to open a sentence ("Your", "The opponent's", "Opponent 2's"). */
  owner: string;
}) {
  const hover = useHoverPreview(companionId(seat));
  const state = companionState(companion.brought);
  return (
    <button
      type="button"
      className={`board-cmdr board-companion${companion.brought ? ' is-used' : ''}`}
      data-companion={seat}
      data-companion-brought={companion.brought}
      aria-label={`${owner} companion ${companion.name}, ${state}`}
      title={`${owner} companion: ${companion.name}. ${state}.`}
      {...hover}
    >
      <span className="board-cmdr-band" style={{ background: bandBackground(companion.colors) }} />
      <span className="board-companion-text">
        <span className="board-cmdr-name">{companion.name}</span>
        <span className="board-companion-state">{state}</span>
      </span>
    </button>
  );
}

/**
 * The command zone of a strip, outlined like the piles beside it: its name on the outline opens the
 * zone; inside, the commanders' cards, the companion, and the commander tax, which opens the commander popup.
 * The commander damage a player took is a card of their own beside it (`PlayerCards.tsx`).
 */
function CommandBox({
  view,
  seat,
  who,
  onOpenZone,
  onInfo,
  counts,
}: {
  view: GameView;
  seat: SeatView;
  who: string;
  onOpenZone: (zone: ZoneRef) => void;
  onInfo: () => void;
  /** The seat's counts (hand, mana pool...): beside the commander, over the cast count and cost. */
  counts: ReactNode;
}) {
  const casts = commanderCasts(seat);
  const commanders = commandersOf(view, seat.id);
  // Only a commander that is in the command zone is drawn there: one on the battlefield (or in a hand,
  // a graveyard...) is that card, where it is. The zone keeps an empty slot for it; the column beside
  // it says how many times each commander was cast and what casting it costs now.
  const isHere = (o: ObjectView) => seat.command.some((c) => c.id === o.id);
  return (
    <Zone
      name="Commander"
      className="board-command"
      data-zone="command"
      data-seat-zone={seat.id}
      label={
        <button
          type="button"
          className="board-zone-btn board-zone-name-btn"
          onClick={() => onOpenZone({ kind: 'command', seat: seat.id })}
          aria-label={`Open ${who} command zone`}
        >
          Commander
        </button>
      }
    >
      <span className="board-cmdr-row">
        <span className="board-cmdr-list">
          {commanders.length === 0 ? (
            <span className="board-dim">empty</span>
          ) : (
            commanders.map((o) =>
              isHere(o) ? (
                <CommanderChip key={o.id} object={o} />
              ) : (
                <span key={o.id} className="board-cmdr-card board-cmdr-slot" aria-hidden="true" />
              ),
            )
          )}
        </span>
        {seat.companion !== undefined && (
          <CompanionChip
            seat={seat.id}
            companion={seat.companion}
            owner={startPossessiveOf(seat.id, view.viewer, view.seats.length)}
          />
        )}
        <span className="board-cmdr-side">
          {counts}
          {/* The info button opens the commander popup: the card, its tax and the commander damage taken. */}
          <button
            type="button"
            className="board-cmdr-facts board-cmdr-tax"
            data-commander-info={seat.id}
            aria-label={`${who} commander: tax and commander damage`}
            title="Commander tax and commander damage"
            onClick={onInfo}
          >
            i
          </button>
          {commanders.map((o, i) => (
            <CommanderStats key={o.id} object={o} here={isHere(o)} casts={casts[i]} />
          ))}
        </span>
      </span>
    </Zone>
  );
}

export function PlayerStrip({
  view,
  seat,
  onOpenZone,
  label,
  onOpenCommander,
}: {
  view: GameView;
  seat: SeatView;
  onOpenZone: (zone: ZoneRef) => void;
  /** The seat's name when the board numbers its opponents (`table-label.ts`); `seatLabel` when absent. */
  label?: string;
  /** Opens the commander popup of a seat (the info button of its commander chip). */
  onOpenCommander: (seat: SeatId) => void;
}) {
  const ix = useInteraction();
  const cardScale = useBoardCardScale();
  const zone = useDropZone({ kind: 'seat', seat: seat.id });
  const mine = seat.id === view.viewer;
  const clickable = ix.clickableSeats.has(seat.id);
  const selected = ix.selectedSeats.has(seat.id);
  const dimmed = ix.dimOthers && !clickable && !selected;
  // CR 800.4j: a player who left the game on their own turn is no longer the active player.
  const active = view.activeSeat === seat.id && view.noActivePlayer !== true;
  const priority = view.prioritySeat === seat.id;
  // A renamed opponent's strip shows the new name at once.
  useSyncExternalStore(subscribeSeatNames, seatNamesVersion, seatNamesVersion);
  const [renaming, setRenaming] = useState(false);
  const canRename = !mine;
  const who = customSeatName(seat.id) ?? label ?? seatLabel(view, seat.id);
  // The signed-in player's own strip also shows the account's name (SPEC 4.4).
  const accountName = useAccountName();
  const shown = mine ? ownSeatLabel(who, accountName) : who;
  const classes = [
    'board-strip',
    mine ? 'board-strip-me' : 'board-strip-opp',
    active ? 'is-active' : '',
    areaClass(view, seat.id),
    priority ? 'has-priority' : '',
    seat.hasLost ? 'has-lost' : '',
  ]
    .filter(Boolean)
    .join(' ');
  // The piles and the commander's card are as wide as a land on the battlefield (`rowSpec`), and show
  // the whole card (488:680).
  const pileW = rowSpec(cardScale).tileW;
  const sizes = {
    '--pile-w': `${pileW}px`,
    '--pile-h': `${Math.round((pileW * 680) / 488)}px`,
  } as CSSProperties;
  const counts = (
    <div className="board-counts">
      {mine && seat.hand?.some((o) => o.keywords.includes('storm')) === true && (
        <span
          className="board-count-item"
          title="Spells cast this turn by both players, before the storm card you cast (CR 702.40a: Storm counts them)"
          data-spells-cast={seat.spellsCastThisTurn}
        >
          <span className="board-stat-label">Spells cast this turn</span>
          <b>{seat.spellsCastThisTurn}</b>
        </span>
      )}
      {seat.landPlaysAllowed > 1 && (
        <span
          className="board-count-item"
          title="Lands played this turn, and how many may be played"
          data-land-plays={`${seat.landsPlayedThisTurn}/${seat.landPlaysAllowed}`}
        >
          <span className="board-stat-label">Land plays</span>
          <b>
            {seat.landsPlayedThisTurn}/{seat.landPlaysAllowed}
          </b>
        </span>
      )}
      <ManaPool pool={seat.manaPool} />
    </div>
  );
  return (
    <div className={classes} style={sizes} {...zone.props}>
      <button
        type="button"
        className={`board-life${clickable ? ' is-clickable' : ''}${selected ? ' is-selected' : ''}${
          dimmed ? ' is-dimmed' : ''
        }`}
        data-seat={seat.id}
        aria-label={`${who}, ${seat.life} life${seat.poison > 0 ? `, ${seat.poison} poison` : ''}${seat.energy !== undefined && seat.energy > 0 ? `, ${seat.energy} energy` : ''}${seat.experience !== undefined && seat.experience > 0 ? `, ${seat.experience} experience` : ''}${seat.rad !== undefined && seat.rad > 0 ? `, ${seat.rad} rad` : ''}${
          view.monarch === seat.id ? ', the monarch' : ''
        }${view.initiative === seat.id ? ', has the initiative' : ''}${seat.dungeon === undefined ? '' : `, in ${seat.dungeon.name}, ${seat.dungeon.roomName}`}${seat.citysBlessing === true ? ', has the city’s blessing' : ''}${seat.enduringStory === true ? ', has an enduring story' : ''}${seat.speed === undefined ? '' : `, speed ${seat.speed} of 4`}${seat.ringTempted === undefined ? '' : `, the Ring has tempted ${seat.ringTempted === 1 ? 'once' : `${seat.ringTempted} times`}`}${clickable ? ', can be chosen' : ''}`}
        aria-pressed={selected}
        tabIndex={clickable ? 0 : -1}
        onClick={(e) => {
          if (clickable) ix.onSeat(seat.id, e.shiftKey);
        }}
      >
        <span
          className="board-seat-name"
          {...(canRename
            ? {
                title: 'Double-click to rename',
                onDoubleClick: (e: MouseEvent) => {
                  e.stopPropagation();
                  setRenaming(true);
                },
              }
            : {})}
        >
          {shown}
        </span>
        <span className="board-life-total">{seat.life}</span>
        <span className="board-seat-flags">
          {seat.hasLost && <span className="board-flag board-flag-warn">Lost</span>}
        </span>
        <span className="board-count-item board-life-hand" title="Cards in hand">
          <span className="board-stat-label">Hand</span>
          <b>{seat.handCount}</b>
          {!mine && <HandBacks count={seat.handCount} />}
          {seat.shownCards !== undefined && (
            // CR 702.57b: the cards this player plays with revealed (a forecast ability).
            <span className="board-flag">
              Revealed: {seat.shownCards.map((c) => c.name).join(', ')}
            </span>
          )}
        </span>
      </button>
      {renaming && (
        // The new name, over the old one. Enter or leaving the box keeps it, Esc gives up, an empty
        // name brings back the usual one.
        <input
          className="board-seat-rename"
          aria-label={`New name for ${who}`}
          defaultValue={customSeatName(seat.id) ?? ''}
          placeholder={label ?? seatLabel(view, seat.id)}
          maxLength={24}
          // biome-ignore lint/a11y/noAutofocus: the box opens on the player's double-click, to type in
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = customSeatName(seat.id) ?? '';
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            setSeatName(seat.id, e.currentTarget.value);
            setRenaming(false);
          }}
        />
      )}
      {!mine && <ClaudeBadge seat={seat.id} />}
      <PlayerCards view={view} seat={seat.id} who={who} />
      <CommandBox
        view={view}
        seat={seat}
        who={who}
        onOpenZone={onOpenZone}
        onInfo={() => onOpenCommander(seat.id)}
        counts={counts}
      />
      <ZonePiles view={view} seat={seat} onOpenZone={onOpenZone} />
    </div>
  );
}
