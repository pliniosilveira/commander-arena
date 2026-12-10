/**
 * The player's cards (issue 783): the commander damage they took, their counters, their designations and their emblems as
 * cards in the strip, beside the player's name, on the row of the command zone and the library. Side by side, never
 * stacked, grouped by kind (`player-cards.ts`); the zone has no outline and grows sideways. A card is hovered or focused
 * to show it whole in the preview panel when it is an object (an emblem, the monarch, the Ring); the others say what they
 * are in their tooltip.
 */
import type { DungeonView, GameView, SeatId } from '@commander-arena/engine';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ringTemptedOf } from '../../game/designations';
import { Art } from './art';
import { type EmblemCard, emblemCardLabel, playerCardsLabel } from './emblems';
import { useHoverPreview } from './hover';
import {
  COMMANDER_DAMAGE_LOSS,
  COUNTER_NAMES,
  type CommanderDamageCard,
  type CounterCard,
  commanderDamageCardTitle,
  commanderDamageLine,
  MAX_SPEED,
  type MarkerCard,
  playerCardGroups,
} from './player-cards';

/** Poison counters (CR 122.1) and the rule that ends the game on them (CR 704.5c). */
export const POISON_TITLE =
  'Poison counters. A player with ten or more poison counters loses the game (CR 704.5c).';

/** Experience counters (CR 122.1): a player keeps them for the rest of the game; cards read how many there are. */
export const EXPERIENCE_TITLE =
  'Experience counters. A player keeps them for the rest of the game, and some cards count them (CR 122.1).';

/** Rad counters (CR 122.1i, 728.1): what they do at the beginning of their player's precombat main phase. */
export const RAD_TITLE =
  'Rad counters. At the beginning of their player’s precombat main phase, that player mills that many cards; for each nonland card milled, they lose 1 life and remove one rad counter (CR 728.1).';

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

/** Day or night (CR 731.2): what turns it, for the card's tooltip. */
export const dayNightTitle = (dayNight: 'day' | 'night'): string =>
  dayNight === 'day'
    ? 'It is day. It becomes night at the next untap step if the previous turn’s active player cast no spells (CR 731.2).'
    : 'It is night. It becomes day at the next untap step if the previous turn’s active player cast two or more spells (CR 731.2).';

/** The names of Scryfall's helper cards for each kind of counter (cards of type "Card" printed to keep them on). */
const COUNTER_CARDS = {
  poison: 'Poison Counter',
  energy: 'Energy Reserve',
  experience: 'Experience',
  rad: 'Rad Counter',
} as const;

const COUNTER_TITLES = {
  poison: POISON_TITLE,
  energy: ENERGY_TITLE,
  experience: EXPERIENCE_TITLE,
  rad: RAD_TITLE,
} as const;

function EmblemTile({ view, card }: { view: GameView; card: EmblemCard }) {
  const hover = useHoverPreview(card.object.id);
  const mine = card.seat === view.viewer;
  const text = card.object.oracleText;
  return (
    <button
      type="button"
      className={`board-pcard board-pcard-${card.kind} ${mine ? 'is-mine' : 'is-theirs'}`}
      data-object-id={card.object.id}
      data-emblem-kind={card.kind}
      data-emblem-owner={card.seat}
      aria-label={emblemCardLabel(view, card)}
      title={`${card.object.name}${mine ? '' : " (opponent's)"}\n${text}`}
      {...hover}
    >
      <span className="board-pcard-name">{card.object.name}</span>
      <span className="board-pcard-text">{text}</span>
      {card.kind === 'monarch' && (
        // The monarch card, when Scryfall has it; a failed load leaves the drawn card (art.tsx).
        <Art name={card.object.name} isToken={false} version="normal" className="board-pcard-art" />
      )}
      {card.kind === 'ring' && (
        // The Ring is an emblem named "The Ring" (CR 701.54c) and Scryfall has its card.
        <Art name={card.object.name} isToken emblem version="normal" className="board-pcard-art" />
      )}
      {card.kind === 'ring' && (
        // How many times the Ring has tempted this player: what its abilities read (CR 701.54c).
        <span
          className="board-pcard-badge"
          data-ring-tempted={ringTemptedOf(view, card.seat)}
          title={ringTitle(ringTemptedOf(view, card.seat))}
        >
          {ringTemptedOf(view, card.seat)}
        </span>
      )}
      {card.kind === 'emblem' && card.object.emblemOf !== undefined && (
        // An effect's emblem is drawn from the emblem card of what made it ("<card> Emblem"), when Scryfall has one with its text.
        <Art
          name={card.object.name}
          isToken
          emblem
          emblemOf={card.object.emblemOf}
          emblemText={text}
          version="normal"
          className="board-pcard-art"
        />
      )}
    </button>
  );
}

/** The titles of the marker cards: what each is, by the rule. */
function markerTitle(view: GameView, card: MarkerCard): string {
  const seat = view.seats.find((s) => s.id === card.seat);
  switch (card.marker) {
    case 'initiative':
      return INITIATIVE_TITLE;
    case 'blessing':
      return BLESSING_TITLE;
    case 'speed':
      return SPEED_TITLE;
    case 'dungeon':
      return seat?.dungeon === undefined ? card.label : dungeonTitle(seat.dungeon);
    case 'day-night':
      return dayNightTitle(card.face === 'Day' ? 'day' : 'night');
  }
}

/** The accessible name of a marker card. */
function markerLabel(card: MarkerCard): string {
  switch (card.marker) {
    case 'speed':
      return card.amount === null
        ? `Max speed, ${MAX_SPEED} of ${MAX_SPEED}`
        : `Speed ${card.amount} of ${MAX_SPEED}`;
    case 'dungeon':
      return `${card.label}, venture marker on ${card.note ?? ''}`;
    default:
      return card.label;
  }
}

/**
 * The whole dungeon card, large, at the left edge while its small card is hovered or focused (issue 744): the dungeon is not an
 * object, so the preview panel has nothing to show for it. The room the marker is on is named under the card.
 */
function DungeonZoom({ card }: { card: MarkerCard }) {
  return createPortal(
    <aside className="board-dungeon-zoom" data-dungeon-zoom={card.face} aria-hidden="true">
      <Art
        name={card.face}
        isToken
        helperCard
        version="normal"
        className="board-dungeon-zoom-art"
      />
      <p className="board-dungeon-zoom-room">
        Venture marker: <b>{card.note}</b>
      </p>
    </aside>,
    document.body,
  );
}

function MarkerTile({ view, card }: { view: GameView; card: MarkerCard }) {
  const [zoomed, setZoomed] = useState(false);
  const zoomable = card.marker === 'dungeon';
  return (
    <div
      className={`board-pcard board-pcard-marker board-pcard-${card.marker}`}
      data-marker={card.marker}
      data-marker-face={card.face}
      role="img"
      aria-label={markerLabel(card)}
      title={markerTitle(view, card)}
      {...(zoomable
        ? {
            tabIndex: 0,
            onMouseEnter: () => setZoomed(true),
            onMouseLeave: () => setZoomed(false),
            onFocus: () => setZoomed(true),
            onBlur: () => setZoomed(false),
          }
        : {})}
    >
      <span className="board-pcard-name">{card.label}</span>
      <Art name={card.face} isToken helperCard version="normal" className="board-pcard-art" />
      {card.amount !== null && (
        // In a corner: the Start Your Engines! picture prints its own track of speeds in the middle.
        <span className="board-pcard-badge is-corner" data-speed={card.amount}>
          {card.amount}
        </span>
      )}
      {card.note !== null && <span className="board-pcard-note">{card.note}</span>}
      {zoomed && <DungeonZoom card={card} />}
    </div>
  );
}

function CommanderDamageTile({
  view,
  who,
  card,
}: {
  view: GameView;
  who: string;
  card: CommanderDamageCard;
}) {
  const line = commanderDamageLine(card);
  return (
    <div
      className={`board-pcard board-pcard-cmdrdmg${card.amount >= COMMANDER_DAMAGE_LOSS - 5 ? ' is-near' : ''}`}
      data-cmdr-damage={card.amount}
      data-cmdr-damage-by={card.commander ?? ''}
      role="img"
      aria-label={line}
      title={commanderDamageCardTitle(who, view, card)}
    >
      {card.commander !== null && (
        // The commander's own card, in shadow: the words are what the card is about.
        <Art
          name={card.commander}
          isToken={false}
          version="normal"
          className="board-pcard-art board-pcard-shade"
          {...(card.from === null ? {} : { owner: card.from })}
        />
      )}
      <span className="board-pcard-caption">
        Commander damage dealt by <b>{card.commander ?? 'a commander'}</b>
      </span>
      <span className="board-pcard-amount">
        {card.amount}/{COMMANDER_DAMAGE_LOSS}
      </span>
    </div>
  );
}

function CounterTile({ card }: { card: CounterCard }) {
  const name = COUNTER_NAMES[card.counter];
  return (
    <div
      className={`board-pcard board-pcard-counter board-pcard-${card.counter}`}
      data-counter={card.counter}
      {...{ [`data-${card.counter}`]: card.amount }}
      role="img"
      aria-label={`${card.amount} ${name.toLowerCase()} ${card.amount === 1 ? 'counter' : 'counters'}`}
      title={COUNTER_TITLES[card.counter]}
    >
      {/* Scryfall's helper card for these counters, when it loads; the drawn card stays under it. */}
      <Art
        name={COUNTER_CARDS[card.counter]}
        isToken
        helperCard
        version="normal"
        className="board-pcard-art"
      />
      <span className="board-pcard-caption">{name}</span>
      <span className="board-pcard-amount board-pcard-count">{card.amount}</span>
      <span className="board-pcard-caption">{card.amount === 1 ? 'counter' : 'counters'}</span>
    </div>
  );
}

export function PlayerCards({ view, seat, who }: { view: GameView; seat: SeatId; who: string }) {
  const groups = playerCardGroups(view, seat);
  if (groups.length === 0) return null;
  return (
    <section
      className="board-pcards"
      data-player-cards={seat}
      aria-label={playerCardsLabel(view, seat)}
    >
      {groups.map((group) => (
        <ul key={group.id} className="board-pcards-group" data-pcards-group={group.id}>
          {group.cards.map((card) => (
            <li
              key={
                card.kind === 'cmdr-damage'
                  ? card.key
                  : card.kind === 'counter'
                    ? card.counter
                    : card.kind === 'marker'
                      ? card.marker
                      : card.object.id
              }
            >
              {card.kind === 'cmdr-damage' ? (
                <CommanderDamageTile view={view} who={who} card={card} />
              ) : card.kind === 'counter' ? (
                <CounterTile card={card} />
              ) : card.kind === 'marker' ? (
                <MarkerTile view={view} card={card} />
              ) : (
                <EmblemTile view={view} card={card} />
              )}
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
