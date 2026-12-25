/** The deck builder's pure core (issue 1174): card roles, the deterministic filler and the deck report. */

export {
  byPopularity,
  type CandidateCard,
  DEFAULT_TARGETS,
  type DeckTargets,
  type EligibilityContext,
  type Ineligibility,
  identityOf,
  ineligibility,
} from './candidates';
export {
  colorWeights,
  type FillInput,
  type FillResult,
  fillDeck,
  landFitsIdentity,
  nonbasicLandCap,
  type SkippedCard,
  spellFitsIdentity,
  splitByWeight,
} from './fill';
export {
  checkDeck,
  type DeckReport,
  type ReportEntry,
  type ReportInput,
  type RoleCount,
  type UnsupportedCard,
} from './report';
export { cardRoles, DECK_ROLES, type DeckRole } from './roles';
