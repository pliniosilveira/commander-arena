/**
 * The cost estimate of a campaign (issue 1175), shown on the plan screen: the planned scenes at a guessed size each, priced with
 * the Claude opponent's price table. The guess is a starting point until real campaigns are measured; the screen says so. Enemy
 * deck builds and battles played by Claude cost extra and are not in it.
 */
import { callCostUsd } from '../game/claude/prices';
import { type ModelMode, modelFor } from '../game/claude/settings';
import { FOLD_AT, RECENT_SCENES } from './session';

/** One scene's call, guessed: the fixed parts mostly from the cache, the story and up to 9 scenes new, the reply with thinking. */
export const SCENE_GUESS = { input: 5000, output: 1500, cacheRead: 2000, cacheWrite: 0 };
/** One fold's call, guessed: the summary and 5 scenes in, a new summary out. */
export const FOLD_GUESS = { input: 4000, output: 1200, cacheRead: 0, cacheWrite: 0 };

/** The estimated cost in dollars of `scenes` scenes, folds included. */
export function estimateScenesUsd(scenes: number, mode: ModelMode): number {
  const folds = Math.max(0, Math.floor((scenes - RECENT_SCENES) / (FOLD_AT - RECENT_SCENES)));
  return (
    scenes * callCostUsd(modelFor(mode, 'planner'), SCENE_GUESS) +
    folds * callCostUsd(modelFor(mode, 'checker'), FOLD_GUESS)
  );
}

/** Dollars as the screens show them: cents under a dollar, otherwise two decimals. */
export function dollars(usd: number): string {
  return usd < 1 ? `${Math.max(0, Math.round(usd * 100))}¢` : `$${usd.toFixed(2)}`;
}
