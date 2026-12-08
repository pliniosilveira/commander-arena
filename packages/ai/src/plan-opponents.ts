/**
 * The opponents' deck profiles for an outside planner (issue 846): what the HeuristicAgent already knows of each
 * opponent's deck (`heuristic-profile.ts`), written so a planner can adapt to it. The owner's question: does the
 * Claude planner lean to early removal and blockers against an aggro deck, and keep its best removal for the
 * biggest threats of a deck even before they appear? It saw the decklists as names only and was never told to.
 *
 * Read only from the decklists (SPEC 9, A31: the AI may know every initial decklist), on any copy of the game the
 * seat may hold: the real state or a determinized sample give the same answer, since the cards a seat owns and
 * their definitions are the same in both. Nothing of a hand, a library order or the game so far is used, so a
 * profile is the same for the whole game and can be sent once and cached.
 *
 * The threats are a heuristic list, not a rules claim: the cards of the deck a player would plan around, the
 * biggest first. A card that wins the game outright, a board wipe, a planeswalker, a creature that kills fast
 * (power 5 or more, or power 3 or more and hard to block), and the deck's commander.
 */
import type { CardId, GameState, SeatId } from '@commander-arena/engine';
import { traitsOf } from './heuristic-card-traits';
import {
  type Archetype,
  type Capabilities,
  deckOf,
  definitionOf,
  type Route,
} from './heuristic-profile';

/** At most this many threats a deck. */
export const MAX_THREATS = 6;

export interface PlanOpponent {
  readonly seat: number;
  readonly archetype: Archetype;
  readonly route: Route;
  /** The mean mana value of its nonland cards, to one decimal. */
  readonly curve: number;
  readonly cards: number;
  readonly creatures: number;
  /** Its nonland cards. */
  readonly spells: number;
  /** The cards of each capability (haste, removal, wipes, counterspells, ...), its commander included. */
  readonly can: Capabilities;
  /** Card names, the biggest threat first; a commander is marked "(commander)". */
  readonly threats: readonly string[];
}

/** How much a card is worth planning around, or null when it is no threat (see the module comment). */
function threatScore(
  def: NonNullable<ReturnType<typeof definitionOf>>,
  commander: boolean,
): number | null {
  const t = traitsOf(def);
  if (t.land) return null;
  const walker = def.faces[0]?.types.includes('planeswalker') === true;
  if (t.winsOutright) return 1000 + t.manaValue;
  if (t.wipe) return 500 + t.manaValue;
  if (walker) return 300 + t.manaValue;
  const fast = t.creature && (t.power >= 5 || (t.evasive && t.power >= 3));
  if (!fast && !commander) return null;
  return 100 + 3 * t.power + (t.evasive ? 6 : 0) + (t.haste ? 3 : 0) + t.manaValue;
}

function threatsOf(state: GameState, seat: SeatId): string[] {
  const best = new Map<string, { score: number; commander: boolean }>();
  for (const id of Object.keys(state.cards).sort() as CardId[]) {
    const instance = state.cards[id];
    const def = definitionOf(state, id);
    if (instance === undefined || instance.owner !== seat || def === undefined) continue;
    const score = threatScore(def, instance.isCommander);
    if (score === null) continue;
    const kept = best.get(def.name);
    if (kept === undefined || score > kept.score) {
      best.set(def.name, { score, commander: instance.isCommander });
    }
  }
  // Highest score first; the name breaks a tie, so the list is the same on every copy (code units, not the locale).
  return [...best]
    .sort(([a, x], [b, y]) => y.score - x.score || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, MAX_THREATS)
    .map(([name, x]) => (x.commander ? `${name} (commander)` : name));
}

/** Every opponent of `me` in `state`, by seat. */
export function opponentsOf(state: GameState, me: SeatId): PlanOpponent[] {
  return state.seats
    .map((_, seat) => seat as SeatId)
    .filter((seat) => seat !== me)
    .map((seat) => {
      const deck = deckOf(state, seat);
      return {
        seat,
        archetype: deck.archetype,
        route: deck.route,
        curve: Math.round(deck.curve * 10) / 10,
        cards: deck.cards,
        creatures: deck.creatures,
        spells: deck.cards - deck.lands,
        can: deck.can,
        threats: threatsOf(state, seat),
      };
    });
}
