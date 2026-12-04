/**
 * A player's strip: life, poison, counts, the command zone with tax and damage taken, then the
 * library, graveyard and exile piles: the zones that are not the battlefield.
 */
import './commander.css';
import type { DungeonView, GameView, ObjectView, SeatId, SeatView } from '@commander-arena/engine';
import { type CSSProperties, type MouseEvent, useState, useSyncExternalStore } from 'react';
import { restrictionWords, riderWords } from '../../game/angels-text';
import { companionId, companionState } from '../../game/companion';
import {
  customSeatName,
  seatNamesVersion,
  setSeatName,
  startPossessiveOf,
  subscribeSeatNames,
} from '../../game/seat-name';
import { useDraggable, useDropZone } from '../dnd/DragProvider';
import { useInteraction } from '../interaction';
import { ManaSymbol } from '../mana';
import { useTextScale } from '../panels/text-size';
import { areaClass } from './active-area';
import { Art } from './art';
import { ClaudeBadge } from './ClaudeBadge';
import { HandBacks } from './Hand';
import { useHoverPreview } from './hover';
import { rowSpec } from './Row';
import {
  bandBackground,
  commanderDamageDealt,
  commanderDamageTaken,
  commandersOf,
  commanderTaxes,
  seatLabel,
} from './resolve';
import { opponentLabel } from './table-label';
import { Zone } from './Zone';
import { ZonePiles } from './ZonePiles';
import type { ZoneRef } from './zone-ref';

/** The public data of a revealed companion (the engine's `CompanionView` is not exported by name). */
type CompanionView = NonNullable<SeatView['companion']>;

export type { ZoneRef } from './zone-ref';

/** Poison counters (CR 122.1) and the rule that ends the game on them (CR 704.5c). */
export const POISON_TITLE =
  'Poison counters. A player with ten or more poison counters loses the game (CR 704.5c).';

/** Experience counters (CR 122.1): a player keeps them for the rest of the game; cards read how many there are. */
export const EXPERIENCE_TITLE =
  'Experience counters. A player keeps them for the rest of the game, and some cards count them (CR 122.1).';

/** Energy counters (CR 107.14, 122.1): paid as {E}; a player keeps them for the rest of the game. */
export const ENERGY_TITLE =
  'Energy counters. {E} is paid by removing one energy counter from yourself; you keep them for the rest of the game (CR 107.14).';

/** Speed (CR 702.179, 702.178): what raises it and what max speed is, for the chip's tooltip. */
export const SPEED_TITLE =
  'Speed. A player with a permanent with start your engines! has speed 1. Once each of their turns, when an opponent loses life, it goes up by 1, to at most 4. At 4 the player has max speed (CR 702.179).';

/** The monarch designation (CR 725.2): what it does, for the chip's tooltip. */
export const MONARCH_TITLE =
  'The monarch. Draws a card at the beginning of their own end step. A creature that deals combat damage to the monarch makes its controller the monarch (CR 725.2).';

/** The initiative (CR 726.2): what it does, for the chip's tooltip. */
export const INITIATIVE_TITLE =
  'The initiative. Its player ventures into Undercity when they take it and at the beginning of their upkeep. A player whose creatures deal combat damage to the player with the initiative takes it (CR 726.2).';

/** A player's dungeon (CR 309, 701.49): the room their venture marker is on and what it does, for the chip's tooltip. */
export const dungeonTitle = (d: DungeonView): string =>
  `${d.name}: the venture marker is on ${d.roomName}. ${d.roomText}${d.bottom ? ' The next venture completes the dungeon.' : ''} (CR 309.4)`;

/** The city's blessing (CR 702.131c, D-264): a designation with no effect of its own; what reads it, for the chip's tooltip. */
export const BLESSING_TITLE =
  'The city’s blessing. Ascend gave it for the rest of the game; it does nothing by itself, other abilities ask whether a player has it (CR 702.131).';

/**
 * The Ring (CR 701.54c, D-196): how many times it has tempted a player, and the abilities of their emblem that are on at that level, for the chip's
 * tooltip. The four lines are the rule's own words; the ones not on yet say from how many temptations they are.
 */
export function ringTitle(tempted: number): string {
  const line = (from: number, text: string) =>
    `${tempted >= from ? '[on]' : `[from ${from}]`} ${text}`;
  return [
    `The Ring has tempted this player ${tempted} ${tempted === 1 ? 'time' : 'times'}.`,
    line(1, "Their Ring-bearer is legendary and can't be blocked by creatures with greater power."),
    line(2, 'Whenever their Ring-bearer attacks, they draw a card, then discard a card.'),
    line(
      3,
      "Whenever their Ring-bearer becomes blocked by a creature, the blocking creature's controller sacrifices it at end of combat.",
    ),
    line(
      4,
      'Whenever their Ring-bearer deals combat damage to a player, each opponent loses 3 life.',
    ),
  ].join('\n');
}

/** Commander damage that loses the game from a single commander (CR 704.6c, 903.10a). */
export const COMMANDER_DAMAGE_LOSS = 21;

/** The tooltip of a commander damage chip: whose commander, how much, and the rule. */
export function commanderDamageTitle(
  who: string,
  d: { from: SeatId | null; name: string | null; amount: number },
  view: GameView,
): string {
  const named = view.seats.length > 2 && d.from !== null;
  const from = named
    ? `${opponentLabel(view, d.from as SeatId)}'s commander`
    : (d.name ?? 'a commander');
  return `${who} ${who === 'You' ? 'have' : 'has'} taken ${d.amount} combat damage from ${from}. ${COMMANDER_DAMAGE_LOSS} from one commander loses the game (CR 704.6c).`;
}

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
function CommanderChip({
  object,
  inZone,
}: {
  object: ObjectView;
  /** The commander is in the command zone. Elsewhere (on the battlefield, in a hand...) the chip only
      names it: what can be done with the card is done where the card is, so the zone never lights up. */
  inZone: boolean;
}) {
  const hover = useHoverPreview(object.id);
  const ix = useInteraction();
  const drag = useDraggable(object.id, 'card', object.name);
  const clickable = inZone && ix.clickable.has(object.id);
  const selected = inZone && ix.selected.has(object.id);
  const badge = inZone ? ix.badge(object.id) : null;
  const draggable = inZone && drag.draggable;
  return (
    <div
      className={`board-cmdr cmdr-chip${clickable ? ' is-clickable' : ''}${selected ? ' is-selected' : ''}${
        draggable && drag.dragging ? ' is-dragging' : ''
      }${inZone ? '' : ' is-away'}`}
      data-commander-chip={object.owner}
    >
      <button
        type="button"
        className="cmdr-chip-main"
        draggable={draggable}
        {...(draggable ? { onDragStart: drag.onDragStart, onDragEnd: drag.onDragEnd } : {})}
        data-object-id={object.id}
        aria-label={`Commander ${object.name}${clickable ? ', can be cast' : ''}${inZone ? '' : ', not in the command zone'}`}
        aria-pressed={selected}
        title={inZone ? object.name : `${object.name} (not in the command zone)`}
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
 * zone; inside, the commanders' cards, the companion, and the commander tax with the commander damage
 * they dealt, which opens the commander popup. The commander damage a player took sits with their life total.
 */
function CommandBox({
  view,
  seat,
  who,
  onOpenZone,
  onInfo,
}: {
  view: GameView;
  seat: SeatView;
  who: string;
  onOpenZone: (zone: ZoneRef) => void;
  onInfo: () => void;
}) {
  const taxes = commanderTaxes(seat);
  const dealt = commanderDamageDealt(view, seat.id);
  const commanders = commandersOf(view, seat.id);
  return (
    <Zone
      name="Command"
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
          Command
        </button>
      }
    >
      <span className="board-cmdr-list">
        {commanders.length === 0 ? (
          <span className="board-dim">empty</span>
        ) : (
          commanders.map((o) => (
            <CommanderChip key={o.id} object={o} inZone={seat.command.some((c) => c.id === o.id)} />
          ))
        )}
      </span>
      {seat.companion !== undefined && (
        <CompanionChip
          seat={seat.id}
          companion={seat.companion}
          owner={startPossessiveOf(seat.id, view.viewer, view.seats.length)}
        />
      )}
      {/* The tax opens the commander popup: the card, its tax and the commander damage taken. */}
      <button
        type="button"
        className={`board-cmdr-facts board-cmdr-tax${taxes.some((t) => t > 0) ? '' : ' board-dim'}`}
        data-commander-info={seat.id}
        aria-label={`${who} commander: tax and commander damage`}
        title="Commander tax. Click for the commander, its tax and the commander damage"
        onClick={onInfo}
      >
        <span>Tax {taxes.length === 0 ? '+0' : taxes.map((t) => `+${t}`).join(' ')}</span>
        {/* The commander damage this player's commanders dealt, beside the tax: only when there is any. */}
        {dealt.map((d) => (
          <span
            key={d.to}
            className={`board-cmdr-dealt${d.amount >= COMMANDER_DAMAGE_LOSS - 5 ? ' is-near' : ''}`}
            data-cmdr-dealt={`${d.to}:${d.amount}`}
            title={`${who === 'You' ? 'Your' : `${who}'s`} commander dealt ${d.amount} combat damage to ${opponentLabel(view, d.to)}. ${COMMANDER_DAMAGE_LOSS} from one commander loses the game (CR 704.6c).`}
          >
            Dmg {d.amount}
            {view.seats.length > 2 ? ` to ${opponentLabel(view, d.to)}` : ''}
          </span>
        ))}
      </button>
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
  const textScale = useTextScale();
  const zone = useDropZone({ kind: 'seat', seat: seat.id });
  const mine = seat.id === view.viewer;
  const clickable = ix.clickableSeats.has(seat.id);
  const selected = ix.selectedSeats.has(seat.id);
  const dimmed = ix.dimOthers && !clickable && !selected;
  const active = view.activeSeat === seat.id;
  const priority = view.prioritySeat === seat.id;
  // A renamed opponent's strip shows the new name at once.
  useSyncExternalStore(subscribeSeatNames, seatNamesVersion, seatNamesVersion);
  const [renaming, setRenaming] = useState(false);
  const canRename = !mine;
  const who = customSeatName(seat.id) ?? label ?? seatLabel(view, seat.id);
  // Commander damage taken sits with the life total, where it cannot be missed (issue 34).
  const taken = commanderDamageTaken(view, seat.id).filter((d) => d.amount > 0);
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
  const pileW = rowSpec('land', textScale).tileW;
  const sizes = {
    '--pile-w': `${pileW}px`,
    '--pile-h': `${Math.round((pileW * 680) / 488)}px`,
  } as CSSProperties;
  return (
    <div className={classes} style={sizes} {...zone.props}>
      <button
        type="button"
        className={`board-life${clickable ? ' is-clickable' : ''}${selected ? ' is-selected' : ''}${
          dimmed ? ' is-dimmed' : ''
        }`}
        data-seat={seat.id}
        aria-label={`${who}, ${seat.life} life${seat.poison > 0 ? `, ${seat.poison} poison` : ''}${seat.energy !== undefined && seat.energy > 0 ? `, ${seat.energy} energy` : ''}${seat.experience !== undefined && seat.experience > 0 ? `, ${seat.experience} experience` : ''}${
          view.monarch === seat.id ? ', the monarch' : ''
        }${view.initiative === seat.id ? ', has the initiative' : ''}${seat.dungeon === undefined ? '' : `, in ${seat.dungeon.name}, ${seat.dungeon.roomName}`}${seat.citysBlessing === true ? ', has the city’s blessing' : ''}${seat.speed === undefined ? '' : `, speed ${seat.speed} of 4`}${seat.ringTempted === undefined ? '' : `, the Ring has tempted ${seat.ringTempted === 1 ? 'once' : `${seat.ringTempted} times`}`}${clickable ? ', can be chosen' : ''}`}
        aria-pressed={selected}
        tabIndex={clickable ? 0 : -1}
        onClick={() => {
          if (clickable) ix.onSeat(seat.id);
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
          {who}
        </span>
        <span className="board-life-total">{seat.life}</span>
        <span className="board-seat-flags">
          {seat.poison > 0 && (
            <span
              className="board-flag board-flag-poison"
              title={POISON_TITLE}
              data-poison={seat.poison}
            >
              {seat.poison} poison
            </span>
          )}
          {seat.energy !== undefined && seat.energy > 0 && (
            <span
              className="board-flag board-flag-energy"
              title={ENERGY_TITLE}
              data-energy={seat.energy}
            >
              {seat.energy} energy
            </span>
          )}
          {seat.experience !== undefined && seat.experience > 0 && (
            <span
              className="board-flag board-flag-experience"
              title={EXPERIENCE_TITLE}
              data-experience={seat.experience}
            >
              {seat.experience} experience
            </span>
          )}
          {view.monarch === seat.id && (
            <span
              className="board-flag board-flag-monarch"
              title={MONARCH_TITLE}
              data-monarch={seat.id}
            >
              <span aria-hidden="true">{'♛ '}</span>Monarch
            </span>
          )}
          {view.initiative === seat.id && (
            <span
              className="board-flag board-flag-initiative"
              title={INITIATIVE_TITLE}
              data-initiative={seat.id}
            >
              <span aria-hidden="true">{'⚑ '}</span>Initiative
            </span>
          )}
          {seat.dungeon !== undefined && (
            <span
              className="board-flag board-flag-dungeon"
              title={dungeonTitle(seat.dungeon)}
              data-dungeon-room={seat.dungeon.room}
            >
              {seat.dungeon.name}: {seat.dungeon.roomName}
            </span>
          )}
          {seat.citysBlessing === true && (
            <span
              className="board-flag board-flag-blessing"
              title={BLESSING_TITLE}
              data-citys-blessing={seat.id}
            >
              <span aria-hidden="true">{'✦ '}</span>City&rsquo;s blessing
            </span>
          )}
          {seat.speed !== undefined && (
            <span
              className={`board-flag board-flag-speed${seat.speed >= 4 ? ' is-max' : ''}`}
              title={SPEED_TITLE}
              data-speed={seat.speed}
            >
              Speed {seat.speed}/4
            </span>
          )}
          {seat.ringTempted !== undefined && (
            <span
              className="board-flag board-flag-ring"
              title={ringTitle(seat.ringTempted)}
              data-ring={seat.ringTempted}
            >
              <span aria-hidden="true">{'◎ '}</span>Ring {seat.ringTempted}
            </span>
          )}
          {taken.map((d, i) => (
            <span
              // One chip per commander that dealt damage; the order is the engine's.
              // biome-ignore lint/suspicious/noArrayIndexKey: positional list of chips
              key={i}
              className={`board-flag board-flag-cmdrdmg${d.amount >= COMMANDER_DAMAGE_LOSS - 5 ? ' is-near' : ''}`}
              title={commanderDamageTitle(who, d, view)}
              data-cmdr-damage={d.amount}
            >
              Cmdr {d.amount}/{COMMANDER_DAMAGE_LOSS}
              {d.from !== null && view.seats.length > 2
                ? ` from ${opponentLabel(view, d.from)}`
                : ''}
            </span>
          ))}
          {active && <span className="board-flag board-flag-turn">Turn</span>}
          {priority && <span className="board-flag board-flag-priority">Priority</span>}
          {seat.hasLost && <span className="board-flag board-flag-warn">Lost</span>}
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
      <div className="board-counts">
        <span className="board-count-item" title="Cards in hand">
          <span className="board-stat-label">Hand</span>
          <b>{seat.handCount}</b>
          {!mine && <HandBacks count={seat.handCount} />}
        </span>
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
      <CommandBox
        view={view}
        seat={seat}
        who={who}
        onOpenZone={onOpenZone}
        onInfo={() => onOpenCommander(seat.id)}
      />
      <ZonePiles view={view} seat={seat} onOpenZone={onOpenZone} />
    </div>
  );
}
