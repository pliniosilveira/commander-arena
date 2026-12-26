/**
 * The deck report of the deck builder (issue 1174): what Claude reads after each change to decide how to fix the deck.
 * Not only "legal or not": which cards the engine cannot play and what each one did, which jobs are short and by how
 * much, the curve and the Game Changers, and, when a pool is given, the best supported replacements.
 *
 * Legality is `validateDeck`'s (CR 903); this module adds support (SPEC 7.1) and the deck's shape. Pure and synchronous.
 */
import type { StoredCard, ValidationIssue } from '../types';
import { deckIdentityOf } from '../validate/card-facts';
import { validateDeck } from '../validate/deck';
import {
  byPopularity,
  type CandidateCard,
  DEFAULT_TARGETS,
  type DeckTargets,
  ineligibility,
} from './candidates';
import { landFitsIdentity, spellFitsIdentity } from './fill';
import { cardRoles, type DeckRole } from './roles';

export interface ReportEntry {
  readonly card: CandidateCard;
  readonly count: number;
}

export interface ReportInput {
  readonly commanders: readonly CandidateCard[];
  readonly main: readonly ReportEntry[];
  readonly targets?: Partial<DeckTargets>;
  /** Candidates for replacements; without it the report suggests nothing. */
  readonly pool?: readonly CandidateCard[];
  /** How many replacements to suggest per problem. Default 5. */
  readonly suggestions?: number;
}

export interface RoleCount {
  readonly role: 'land' | 'ramp' | 'draw' | 'removal' | 'wipe';
  readonly count: number;
  readonly target: number;
}

export interface UnsupportedCard {
  readonly name: string;
  readonly roles: readonly DeckRole[];
  /** Supported cards in the pool that do the same job, most popular first. */
  readonly replacements: readonly string[];
}

export interface DeckReport {
  /** Legal (CR 903), every card supported, and no job below its target. */
  readonly ready: boolean;
  readonly legal: boolean;
  readonly cardCount: number;
  /** `validateDeck`'s errors and warnings. */
  readonly issues: readonly ValidationIssue[];
  readonly unsupported: readonly UnsupportedCard[];
  readonly roles: readonly RoleCount[];
  /** The jobs below target, with the most popular eligible cards that would fill them. */
  readonly short: readonly (RoleCount & { readonly candidates: readonly string[] })[];
  /** Average mana value of the spells (lands left out). */
  readonly averageManaValue: number;
  readonly gameChangers: readonly string[];
  /** Over the cap of the targets, when one is set. */
  readonly tooManyGameChangers: boolean;
  /** The non-land tutors in the deck, by name. */
  readonly tutors: readonly string[];
  readonly tooManyTutors: boolean;
}

const COUNTED = ['land', 'ramp', 'draw', 'removal', 'wipe'] as const;

function countsFor(role: (typeof COUNTED)[number], roles: readonly DeckRole[]): boolean {
  return roles.includes(role) || (role === 'removal' && roles.includes('counter'));
}

function targetOf(role: (typeof COUNTED)[number], targets: DeckTargets): number {
  return role === 'land' ? targets.lands : targets[role];
}

export function checkDeck(input: ReportInput): DeckReport {
  const targets: DeckTargets = { ...DEFAULT_TARGETS, ...input.targets };
  const limit = input.suggestions ?? 5;
  const commanders = input.commanders.map((c) => c.stored);
  const entries = input.main.filter((entry) => entry.count > 0);
  const validation = validateDeck({
    commanders,
    main: entries.map((entry) => ({ card: entry.card.stored, count: entry.count })),
  });
  const issues = validation.issues.filter((issue) => issue.severity !== 'info');
  const cards: StoredCard[] = entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.card.stored),
  );
  const cardRolesOf = new Map<string, DeckRole[]>();
  const rolesOf = (card: StoredCard) => {
    let roles = cardRolesOf.get(card.name);
    if (roles === undefined) {
      roles = cardRoles(card);
      cardRolesOf.set(card.name, roles);
    }
    return roles;
  };

  const { identity } = deckIdentityOf(commanders, cards);
  const allCards = [...commanders, ...cards];
  const inDeck = new Set(allCards.map((card) => card.name.toLowerCase()));
  const gameChangers = [
    ...new Set(allCards.filter((c) => c.gameChanger === true).map((c) => c.name)),
  ];
  const tutors = [...new Set(cards.filter((c) => rolesOf(c).includes('tutor')).map((c) => c.name))];
  const pool = [...(input.pool ?? [])].sort(byPopularity);
  // Never suggest a card the filler itself would leave out.
  const fits = (card: StoredCard) =>
    rolesOf(card).includes('land')
      ? landFitsIdentity(card, identity)
      : spellFitsIdentity(card, identity);
  const eligible = (candidate: CandidateCard) =>
    fits(candidate.stored) &&
    ineligibility(candidate, {
      identity,
      inDeck,
      excluded: new Set(),
      gameChangers: gameChangers.length,
      maxGameChangers: targets.maxGameChangers,
      tutors: tutors.length,
      maxTutors: targets.maxTutors,
    }) === null;

  const roles: RoleCount[] = COUNTED.map((role) => ({
    role,
    count: cards.filter((card) => countsFor(role, rolesOf(card))).length,
    target: targetOf(role, targets),
  }));
  const short = roles
    .filter((entry) => entry.count < entry.target)
    .map((entry) => ({
      ...entry,
      candidates: pool
        .filter((c) => eligible(c) && countsFor(entry.role, rolesOf(c.stored)))
        .slice(0, limit)
        .map((c) => c.stored.name),
    }));

  const unsupported: UnsupportedCard[] = [...input.commanders, ...entries.map((e) => e.card)]
    .filter((candidate) => !candidate.supported)
    .map((candidate) => {
      const jobs = rolesOf(candidate.stored);
      const replacements = pool
        .filter(
          (c) =>
            eligible(c) &&
            (jobs.length === 0 || rolesOf(c.stored).some((role) => jobs.includes(role))),
        )
        .slice(0, limit)
        .map((c) => c.stored.name);
      return { name: candidate.stored.name, roles: jobs, replacements };
    });

  const spells = cards.filter((card) => !rolesOf(card).includes('land'));
  const averageManaValue =
    spells.length === 0
      ? 0
      : Math.round((spells.reduce((sum, card) => sum + card.cmc, 0) / spells.length) * 100) / 100;
  const tooManyGameChangers =
    targets.maxGameChangers !== null && gameChangers.length > targets.maxGameChangers;
  const tooManyTutors = targets.maxTutors !== null && tutors.length > targets.maxTutors;

  return {
    ready:
      validation.ok &&
      unsupported.length === 0 &&
      short.length === 0 &&
      !tooManyGameChangers &&
      !tooManyTutors,
    legal: validation.ok,
    cardCount: allCards.length,
    issues,
    unsupported,
    roles,
    short,
    averageManaValue,
    gameChangers,
    tooManyGameChangers,
    tutors,
    tooManyTutors,
  };
}
