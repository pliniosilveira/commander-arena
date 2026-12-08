/**
 * AI agents. Depends only on the engine's public API and never sees hidden information.
 */
export type { Agent, DecideContext, FallbackRecord } from './agent';
export { DEFAULT_BUDGET_MS } from './agent';
export {
  AGENT_FACTORIES,
  type AgentFactory,
  type AgentKind,
  MATCH_LIMITS,
  type MatchDeck,
  type MatchGame,
  type MatchOptions,
  type MatchResult,
  playMatch,
  type ReasonCounts,
  type Side,
} from './arena';
export { ARENA_DECKS } from './arena-decks';
export {
  CasualAgent,
  type CasualAgentOptions,
  createCasualHandlers,
} from './casual-agent';
export {
  type Evaluation,
  evaluate,
  lifeValue,
  type ScoreTerm,
} from './evaluate';
export { GreedyAgent, type GreedyAgentOptions } from './greedy-agent';
export { HeuristicAgent, type HeuristicAgentOptions, simAgentsOf } from './heuristic-agent';
export type { Cut, SearchWork } from './heuristic-budget';
export { PlanService } from './heuristic-plan-runner';
export type {
  Line,
  PlanJobSpec,
  PlayOutJob,
  PlayOutPool,
  PlayOutTrace,
} from './heuristic-plan-types';
export type { PlanWork } from './heuristic-plan-work';
export { firstAcceptedAction, firstSafeAction, preferredActions } from './legal';
export {
  defenseTier,
  hasRealChoice,
  instantPlays,
  postCombatTier,
  responseAvailable,
} from './plan-batch';
export { ESCALATE_AFTER_FAILURES, escalationFor, lethalOnBoard } from './plan-escalation';
export {
  MULLIGAN_JSON_SCHEMA,
  type MulliganAnswer,
  type MulliganRules,
  mulliganRequest,
  parseMulligan,
} from './plan-mulligan';
export { namesIn, sameAction } from './plan-names';
export { MAX_THREATS, opponentsOf, type PlanOpponent } from './plan-opponents';
export { applyPatch, PATCH_OP_SCHEMA, type PatchOp, parsePatch } from './plan-patch';
export {
  CHECK_JSON_SCHEMA,
  type CheckVerdict,
  PLAN_JSON_SCHEMA,
  parseCheck,
  parsePlan,
} from './plan-schema';
export {
  type KnownDecklist,
  type PlanSummary,
  summarize,
  summaryIds,
} from './plan-summary';
export { LIFE_DROP_MIN, type Trigger, type TriggerRule } from './plan-triggers';
export type {
  AdjustRecord,
  AdvisorFailure,
  AdvisorStatus,
  CallRecord,
  CheckReply,
  CheckRequest,
  ModelRole,
  MulliganReply,
  MulliganRequest,
  Plan,
  PlanAdvisor,
  PlanNote,
  PlanReason,
  PlanReply,
  PlanRequest,
  PlanStep,
  TokenUsage,
  TriggerRecord,
} from './plan-types';
export {
  BACKOFF_MAX_MS,
  BACKOFF_MS,
  MAX_CHECKS_PER_TURN,
  MAX_FAILED_CALLS_PER_TURN,
  MAX_PLANS_PER_TURN,
  PlannedAgent,
  type PlannedAgentOptions,
  SHADOW_MIN_SHARE,
  type ShadowCounts,
  type ShadowEntry,
} from './planned-agent';
export {
  createRandomHandlers,
  MIN_KEEP_SIZE,
  RandomLegalAgent,
  type RandomLegalAgentOptions,
} from './random-agent';
export {
  type ExplainingAgent,
  isExplaining,
  REASONS,
  type Reason,
  type ReasonRecord,
  reasonHistogram,
  summarizeAction,
} from './reasons';
export type {
  ActionStep,
  EndReason,
  GameRun,
  LoggedAction,
  RejectedAction,
  RunCounters,
  RunOptions,
} from './runner';
export { replayGame, runGame } from './runner';
export {
  playTable,
  type TableDeck,
  type TableGame,
  type TableOptions,
  type TableResult,
} from './table';
export {
  type AttackGroup,
  type EliminationCause,
  type TableEvent,
  TableObserver,
} from './table-events';
export {
  type AgentReport,
  type AttackStats,
  type BlockStats,
  type PositionStats,
  type RemovalStats,
  type SurvivalStats,
  type TableReport,
  tableReport,
  VALUE_BANDS,
} from './table-report';
export {
  type AgentWeights,
  DEFAULT_WEIGHTS,
  type PartialWeights,
  withWeights,
} from './weights';
