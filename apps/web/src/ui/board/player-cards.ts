/**
 * The cards of a player that are not game objects on the battlefield (issue 783): the commander damage they took, their
 * counters, their designations, their dungeon, their emblems, and day or night on the active player's strip, laid side by
 * side in their strip. Similar cards are grouped: all commander damage together, then the counters, then the designations
 * (monarch, initiative, city's blessing, speed, the Ring), then the dungeon, then the emblems, then day or night.
 * Pure: a function of the view.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
import { type EmblemCard, emblemCards } from './emblems';
import { opponentLabel } from './table-label';

/** Commander damage that loses the game from a single commander (CR 704.6c, 903.10a). */
export const COMMANDER_DAMAGE_LOSS = 21;

/** Commander damage this player took from one commander (CR 903.10a). */
export interface CommanderDamageCard {
  readonly kind: 'cmdr-damage';
  /** The engine's key, `"<victim>:<card>"`. */
  readonly key: string;
  readonly seat: SeatId;
  readonly amount: number;
  /** The commander's card name, to draw it and name it; null when the view does not name it. */
  readonly commander: string | null;
  /** The seat whose commander it is; null when the view does not say. */
  readonly from: SeatId | null;
}

export type CounterKind = 'poison' | 'energy' | 'experience' | 'rad';

/** Counters a player has (CR 122.1). */
export interface CounterCard {
  readonly kind: 'counter';
  readonly counter: CounterKind;
  readonly seat: SeatId;
  readonly amount: number;
}

export type MarkerKind = 'initiative' | 'blessing' | 'speed' | 'dungeon' | 'day-night';

/**
 * A designation or state of a player that is no object, drawn from Scryfall's helper card (or its face) of that name:
 * the initiative (CR 726), the city's blessing (CR 702.131), speed (CR 702.179), the dungeon with its venture marker
 * (CR 309), day or night (CR 731).
 */
export interface MarkerCard {
  readonly kind: 'marker';
  readonly marker: MarkerKind;
  readonly seat: SeatId;
  /** The name of the helper card, or of its face, that draws it ("The Initiative", "Max Speed", "Tomb of Annihilation"). */
  readonly face: string;
  /** The name the drawn card shows while the picture loads, or when it cannot. */
  readonly label: string;
  /** A number over the card (speed); null for none. */
  readonly amount: number | null;
  /** A line over the bottom of the card (the dungeon's room); null for none. */
  readonly note: string | null;
}

export type PlayerCard = CommanderDamageCard | CounterCard | EmblemCard | MarkerCard;

export type PlayerCardGroupId =
  | 'cmdr-damage'
  | 'counters'
  | 'designations'
  | 'dungeon'
  | 'emblems'
  | 'day-night';

export interface PlayerCardGroup {
  readonly id: PlayerCardGroupId;
  readonly cards: readonly PlayerCard[];
}

/** The counters' names, as a card shows them. */
export const COUNTER_NAMES: Readonly<Record<CounterKind, string>> = {
  poison: 'Poison',
  energy: 'Energy',
  experience: 'Experience',
  rad: 'Rad',
};

/** The commander damage cards of a player, in the engine's order; none for a commander that dealt nothing. */
export function commanderDamageCards(view: GameView, seat: SeatId): CommanderDamageCard[] {
  return Object.entries(view.commanderDamage)
    .filter(([key, amount]) => key.startsWith(`${seat}:`) && amount > 0)
    .map(([key, amount]) => ({
      kind: 'cmdr-damage',
      key,
      seat,
      amount,
      commander: view.commanderDamageNames[key] ?? null,
      from: view.commanderDamageSources[key] ?? null,
    }));
}

/** The counter cards of a player: poison, energy, experience, rad, each only when there is at least one. */
export function counterCards(view: GameView, seat: SeatId): CounterCard[] {
  const s = view.seats.find((x) => x.id === seat);
  if (s === undefined) return [];
  const amounts: readonly [CounterKind, number][] = [
    ['poison', s.poison],
    ['energy', s.energy ?? 0],
    ['experience', s.experience ?? 0],
    ['rad', s.rad ?? 0],
  ];
  return amounts
    .filter(([, amount]) => amount > 0)
    .map(([counter, amount]) => ({ kind: 'counter', counter, seat, amount }));
}

/** Speed at which a player has max speed (CR 702.179). */
export const MAX_SPEED = 4;

const marker = (
  m: MarkerKind,
  seat: SeatId,
  face: string,
  label: string,
  amount: number | null = null,
  note: string | null = null,
): MarkerCard => ({ kind: 'marker', marker: m, seat, face, label, amount, note });

/** The designation cards of a player that are no objects: the initiative, the city's blessing, speed. */
export function markerCards(view: GameView, seat: SeatId): MarkerCard[] {
  const s = view.seats.find((x) => x.id === seat);
  if (s === undefined) return [];
  const cards: MarkerCard[] = [];
  if (view.initiative === seat)
    cards.push(marker('initiative', seat, 'The Initiative', 'The Initiative'));
  if (s.citysBlessing === true) {
    cards.push(marker('blessing', seat, "City's Blessing", "City's Blessing"));
  }
  if (s.speed !== undefined) {
    // The card is two-faced: Start Your Engines! until the player has max speed, Max Speed from then on. The Max Speed face
    // prints its 4, so only the other face carries the number.
    const max = s.speed >= MAX_SPEED;
    const face = max ? 'Max Speed' : 'Start Your Engines!';
    cards.push(marker('speed', seat, face, face, max ? null : s.speed));
  }
  return cards;
}

/** The dungeon card of a player, with the room the venture marker is on (CR 309.4); none outside a dungeon. */
export function dungeonCards(view: GameView, seat: SeatId): MarkerCard[] {
  const d = view.seats.find((x) => x.id === seat)?.dungeon;
  return d === undefined ? [] : [marker('dungeon', seat, d.name, d.name, null, d.roomName)];
}

/** Day or night (CR 731) is the game's, not a player's: its card lies on the strip of the player whose turn it is. */
export function dayNightCards(view: GameView, seat: SeatId): MarkerCard[] {
  if (view.dayNight === null || view.activeSeat !== seat) return [];
  const face = view.dayNight === 'day' ? 'Day' : 'Night';
  return [marker('day-night', seat, face, face)];
}

/** The groups of a player's cards in the order they are laid out; a group with no card is left out. */
export function playerCardGroups(view: GameView, seat: SeatId): PlayerCardGroup[] {
  const emblems = emblemCards(view, seat);
  const monarch = emblems.filter((c) => c.kind === 'monarch');
  const ring = emblems.filter((c) => c.kind === 'ring');
  const groups: PlayerCardGroup[] = [
    { id: 'cmdr-damage', cards: commanderDamageCards(view, seat) },
    { id: 'counters', cards: counterCards(view, seat) },
    { id: 'designations', cards: [...monarch, ...markerCards(view, seat), ...ring] },
    { id: 'dungeon', cards: dungeonCards(view, seat) },
    { id: 'emblems', cards: emblems.filter((c) => c.kind === 'emblem') },
    { id: 'day-night', cards: dayNightCards(view, seat) },
  ];
  return groups.filter((g) => g.cards.length > 0);
}

/** The line a commander damage card shows: "Commander damage dealt by Yargle: 9/21". */
export function commanderDamageLine(card: CommanderDamageCard): string {
  return `Commander damage dealt by ${card.commander ?? 'a commander'}: ${card.amount}/${COMMANDER_DAMAGE_LOSS}`;
}

/** The tooltip of a commander damage card: who took it (`who`, the strip's name of the player), from whose commander, and the rule. */
export function commanderDamageCardTitle(
  who: string,
  view: GameView,
  card: CommanderDamageCard,
): string {
  const whose =
    card.from === null || view.seats.length <= 2 ? '' : ` (${opponentLabel(view, card.from)}'s)`;
  return `${who} ${who === 'You' ? 'have' : 'has'} taken ${card.amount} combat damage from ${card.commander ?? 'a commander'}${whose}. ${COMMANDER_DAMAGE_LOSS} from one commander loses the game (CR 704.6c).`;
}
