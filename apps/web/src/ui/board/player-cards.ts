/**
 * The cards of a player that are not game objects on the battlefield (issue 783): the commander damage they took, their
 * counters, their designations and their emblems, laid side by side in their strip. Similar cards are grouped: all
 * commander damage together, then the counters, then the designations (monarch, the Ring), then the emblems.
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

export type CounterKind = 'poison' | 'energy' | 'experience';

/** Counters a player has (CR 122.1). */
export interface CounterCard {
  readonly kind: 'counter';
  readonly counter: CounterKind;
  readonly seat: SeatId;
  readonly amount: number;
}

export type PlayerCard = CommanderDamageCard | CounterCard | EmblemCard;

export type PlayerCardGroupId = 'cmdr-damage' | 'counters' | 'designations' | 'emblems';

export interface PlayerCardGroup {
  readonly id: PlayerCardGroupId;
  readonly cards: readonly PlayerCard[];
}

/** The counters' names, as a card shows them. */
export const COUNTER_NAMES: Readonly<Record<CounterKind, string>> = {
  poison: 'Poison',
  energy: 'Energy',
  experience: 'Experience',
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

/** The counter cards of a player: poison, energy, experience, each only when there is at least one. */
export function counterCards(view: GameView, seat: SeatId): CounterCard[] {
  const s = view.seats.find((x) => x.id === seat);
  if (s === undefined) return [];
  const amounts: readonly [CounterKind, number][] = [
    ['poison', s.poison],
    ['energy', s.energy ?? 0],
    ['experience', s.experience ?? 0],
  ];
  return amounts
    .filter(([, amount]) => amount > 0)
    .map(([counter, amount]) => ({ kind: 'counter', counter, seat, amount }));
}

/** The groups of a player's cards in the order they are laid out; a group with no card is left out. */
export function playerCardGroups(view: GameView, seat: SeatId): PlayerCardGroup[] {
  const emblems = emblemCards(view, seat);
  const groups: PlayerCardGroup[] = [
    { id: 'cmdr-damage', cards: commanderDamageCards(view, seat) },
    { id: 'counters', cards: counterCards(view, seat) },
    { id: 'designations', cards: emblems.filter((c) => c.kind !== 'emblem') },
    { id: 'emblems', cards: emblems.filter((c) => c.kind === 'emblem') },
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
