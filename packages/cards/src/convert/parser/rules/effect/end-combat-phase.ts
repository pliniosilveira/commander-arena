/**
 * Effect rule of the Klingon Fury deck, Merciful Mandate: "Untap all creatures you control. If it's a combat phase, you may end the combat phase."
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.end-combat-phase`: "end the combat phase" (CR 724.2: the triggers waiting cease to exist, every object on the stack is exiled, state-based actions are checked with no
 * priority, and the game skips to the next phase with no end of combat step). The engine's `endCombatPhase`. Not read: another phase ("end the main phase"), "the turn" (CR 724.1), "this
 * combat", a number of phases, more words after it.
 */
export const EFFECT_END_COMBAT_PHASE = defineRule<Clauses>({
  id: 'effect.end-combat-phase',
  family: 'effect',
  leading: ['end'],
  cites: ['CR 724.2 (Ending Turns and Phases)'],
  examples: ['end the combat phase'],
  rejects: [
    'end the turn',
    'end the main phase',
    'end this combat',
    'end the combat',
    'end the combat phase and draw a card',
    'end the combat phases',
    'end each combat phase',
  ],
  parse: single(
    'effect.end-combat-phase',
    pattern(/end the combat phase(?![\p{L}\p{N}])(?! and\b)/iu),
    () => ({ verb: 'endCombatPhase', args: {} }),
  ),
});

/**
 * `effect.end-the-turn`: "end the turn" (CR 724.1: the triggers waiting cease to exist, every object on the stack is exiled, state-based actions are checked with no priority, the phase and
 * step end and the game skips to the cleanup step with no end step). The engine's `endTheTurn`. Not read: "end the combat phase", another phase, "this turn", a number of turns, more
 * words after it.
 */
export const EFFECT_END_THE_TURN = defineRule<Clauses>({
  id: 'effect.end-the-turn',
  family: 'effect',
  leading: ['end'],
  cites: ['CR 724.1 (Ending Turns and Phases)'],
  examples: ['end the turn'],
  rejects: [
    'end the combat phase',
    'end the main phase',
    'end this turn',
    'end the turns',
    'end the turn and draw a card',
    'end each turn',
  ],
  parse: single('effect.end-the-turn', pattern(/end the turn(?![\p{L}\p{N}])(?! and\b)/iu), () => ({
    verb: 'endTheTurn',
    args: {},
  })),
});

export const END_COMBAT_PHASE_EFFECT_RULES = [EFFECT_END_COMBAT_PHASE, EFFECT_END_THE_TURN];
