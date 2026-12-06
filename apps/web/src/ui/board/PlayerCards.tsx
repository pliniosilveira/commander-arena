/**
 * The player's cards (issue 783): the commander damage they took, their counters, their designations and their emblems as
 * cards in the strip, beside the player's name, on the row of the command zone and the library. Side by side, never
 * stacked, grouped by kind (`player-cards.ts`); the zone has no outline and grows sideways. A card is hovered or focused
 * to show it whole in the preview panel when it is an object (an emblem, the monarch, the Ring); the others say what they
 * are in their tooltip.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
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
  playerCardGroups,
} from './player-cards';

/** Poison counters (CR 122.1) and the rule that ends the game on them (CR 704.5c). */
export const POISON_TITLE =
  'Poison counters. A player with ten or more poison counters loses the game (CR 704.5c).';

/** Experience counters (CR 122.1): a player keeps them for the rest of the game; cards read how many there are. */
export const EXPERIENCE_TITLE =
  'Experience counters. A player keeps them for the rest of the game, and some cards count them (CR 122.1).';

/** Energy counters (CR 107.14, 122.1): paid as {E}; a player keeps them for the rest of the game. */
export const ENERGY_TITLE =
  'Energy counters. {E} is paid by removing one energy counter from yourself; you keep them for the rest of the game (CR 107.14).';

/** The names of Scryfall's helper cards for each kind of counter (cards of type "Card" printed to keep them on). */
const COUNTER_CARDS = {
  poison: 'Poison Counter',
  energy: 'Energy Reserve',
  experience: 'Experience',
} as const;

const COUNTER_TITLES = {
  poison: POISON_TITLE,
  energy: ENERGY_TITLE,
  experience: EXPERIENCE_TITLE,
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
                    : card.object.id
              }
            >
              {card.kind === 'cmdr-damage' ? (
                <CommanderDamageTile view={view} who={who} card={card} />
              ) : card.kind === 'counter' ? (
                <CounterTile card={card} />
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
