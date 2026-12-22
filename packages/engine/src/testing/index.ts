/**
 * The scenario DSL (SPEC 17.3 A12, D-012). A test-only entry point of the engine
 * (`@commander-arena/engine/testing`): it is not part of the public API of `src/index.ts`, so it
 * never reaches a production bundle, and only test code may import it (`pnpm lint`).
 */
// The synthetic cards of the Opposition Agent tests: defined by each scenario (`define`), not in `SYNTHETIC_CARDS`, so the seeded random decks of the AI tests do not draw them.
export { SYNTHETIC_OPPOSITION_AGENT_LIST } from '../cards/fixtures/synthetic-opposition-agent';
export { createDriver, type DriverOptions } from './driver';
export { type ScenarioBuilder, type ScenarioOptions, scenario } from './scenario';
export { startGame } from './start';
export * from './types';
