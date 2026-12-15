/**
 * The effect of Leadership Vacuum (issue 249): "Target player returns each commander they control from the battlefield to the command zone." (CR 903.9, 115.1, 400.3).
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/** "target player", "target opponent": the one player whose commanders return (a target, never "each"). */
const TARGET_PLAYER = satisfy(
  family<IrNoun>('noun', { only: ['noun.player'] }),
  (n) => n.det === 'target' && n.anyNumber !== true && n.count === undefined,
);

/**
 * `effect.player-returns-commanders`: "Target player returns each commander they control from the battlefield to the command zone." (CR 903.9: a commander may go to the command
 * zone; CR 115.1: the player is a target; CR 400.3: a card goes to the command zone of its owner). The engine's `moveToZone` of every commander on the battlefield that the player
 * controls (as the effect resolves, read with `controllerOf`), to the command zone. Not read: "you", "each player", a zone other than the battlefield, only some commanders, another
 * destination, a reason for the return.
 */
export const EFFECT_PLAYER_RETURNS_COMMANDERS = defineRule<Clauses>({
  id: 'effect.player-returns-commanders',
  family: 'effect',
  leading: ['target'],
  cites: ['CR 903.9 (Commander)', 'CR 115.1 (Targets)', 'CR 400.3 (General)'],
  examples: [
    'target player returns each commander they control from the battlefield to the command zone',
    'Target opponent returns each commander they control from the battlefield to the command zone',
  ],
  rejects: [
    'you return each commander you control from the battlefield to the command zone',
    'each player returns each commander they control from the battlefield to the command zone',
    'target player returns each commander they control from the graveyard to the command zone',
    'target player returns each commander they control from the battlefield to their hand',
    'target player returns a commander they control from the battlefield to the command zone',
    'target player returns each commander they control from the battlefield to the command zone and draws a card',
  ],
  parse: single(
    'effect.player-returns-commanders',
    sequence(
      TARGET_PLAYER,
      pattern(
        /\s+returns each commander they control from the battlefield to the command zone(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    ),
    ([player]) => ({ verb: 'playerReturnsCommanders', args: { player } }),
  ),
});

export const COMMANDER_RETURN_RULES = [EFFECT_PLAYER_RETURNS_COMMANDERS];
