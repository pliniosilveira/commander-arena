/**
 * The shared pieces of the deck builder (issue 1174): a candidate card with its support status, the slot targets of a
 * deck, and the test of whether a candidate may go into a deck at all. Pure and synchronous.
 */
import type { ColorLetter, StoredCard } from '../types';
import { colorIdentityOf, isBasicLand, offIdentityColors } from '../validate/card-facts';
import { cardRoles } from './roles';

/** A card the builder may pick, with whether the engine fully supports it (SPEC 7.1). */
export interface CandidateCard {
  readonly stored: StoredCard;
  readonly supported: boolean;
}

/**
 * How many cards of each job a deck aims for. `removal` counts removal and counterspells together (both answer a threat).
 * `maxGameChangers` caps the Game Changers (Scryfall's `game_changer` flag), the main knob of a deck's power level;
 * `maxTutors` caps the non-land tutors (`cardRoles`), the other one. Null means no cap.
 */
export interface DeckTargets {
  readonly lands: number;
  readonly ramp: number;
  readonly draw: number;
  readonly removal: number;
  readonly wipe: number;
  readonly maxGameChangers: number | null;
  readonly maxTutors: number | null;
}

/** The usual shape of a casual Commander deck: 36 lands, 10 ramp, 10 draw, 8 removal, 2 wipes. */
export const DEFAULT_TARGETS: DeckTargets = {
  lands: 36,
  ramp: 10,
  draw: 10,
  removal: 8,
  wipe: 2,
  maxGameChangers: null,
  maxTutors: null,
};

/** Why a candidate cannot go into the deck, or null when it can. */
export type Ineligibility =
  | 'unsupported'
  | 'outside color identity'
  | 'not legal in Commander'
  | 'excluded'
  | 'already in the deck'
  | 'too many Game Changers'
  | 'too many tutors';

export interface EligibilityContext {
  readonly identity: readonly ColorLetter[];
  /** Lower-case names already in the deck (commanders included). */
  readonly inDeck: ReadonlySet<string>;
  /** Lower-case names the request rules out. */
  readonly excluded: ReadonlySet<string>;
  readonly gameChangers: number;
  readonly maxGameChangers: number | null;
  readonly tutors: number;
  readonly maxTutors: number | null;
}

export function identityOf(commanders: readonly StoredCard[]): ColorLetter[] {
  return colorIdentityOf(commanders);
}

export function ineligibility(
  card: CandidateCard,
  context: EligibilityContext,
): Ineligibility | null {
  const { stored } = card;
  const key = stored.name.toLowerCase();
  if (context.excluded.has(key)) return 'excluded';
  if (!card.supported) return 'unsupported';
  if (stored.commanderLegality !== 'legal' && stored.commanderLegality !== 'restricted') {
    return 'not legal in Commander';
  }
  if (offIdentityColors(stored, context.identity).length > 0) return 'outside color identity';
  if (context.inDeck.has(key) && !isBasicLand(stored)) return 'already in the deck';
  if (
    stored.gameChanger === true &&
    context.maxGameChangers !== null &&
    context.gameChangers >= context.maxGameChangers
  ) {
    return 'too many Game Changers';
  }
  if (
    context.maxTutors !== null &&
    context.tutors >= context.maxTutors &&
    cardRoles(stored).includes('tutor')
  ) {
    return 'too many tutors';
  }
  return null;
}

/** Most popular first (lowest EDHREC rank), cards without a rank last, then by name so the order never depends on input order. */
export function byPopularity(a: CandidateCard, b: CandidateCard): number {
  const ra = a.stored.edhrecRank ?? Number.POSITIVE_INFINITY;
  const rb = b.stored.edhrecRank ?? Number.POSITIVE_INFINITY;
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (a.stored.name === b.stored.name) return 0;
  return a.stored.name < b.stored.name ? -1 : 1;
}
