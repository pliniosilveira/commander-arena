/**
 * Effect rules about blocks: "each opponent can't block with more than one creature this combat" (Mirri, Weatherlight Duelist; CR 509.1b) and, after "you may", "have target creature block
 * it this turn if able" (Grappling Hook; CR 509.1c).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const LIMIT_ID = 'effect.limit-blockers';

/** The words are the whole instruction: the engine's `limitBlockers` of each opponent for this combat. Not read: another player, another number or span, "attack with". */
export const EFFECT_LIMIT_BLOCKERS = defineRule<Clauses>({
  id: LIMIT_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 509.1b (Declare Blockers Step)', 'CR 611.2a (Continuous Effects)'],
  examples: ["each opponent can't block with more than one creature this combat"],
  rejects: [
    "each player can't block with more than one creature this combat",
    "each opponent can't block with more than two creatures this combat",
    "each opponent can't block with more than one creature this turn",
    "each opponent can't block with more than one creature",
    "each opponent can't attack with more than one creature this combat",
    "target opponent can't block with more than one creature this combat",
  ],
  parse: single(
    LIMIT_ID,
    pattern(
      /each opponent can['’]t block with more than one creature this combat(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'limitBlockers', args: {} }),
  ),
});

const BLOCK_IT_ID = 'effect.have-target-block-it';

/**
 * The causative after "you may": the target creature is required to block "it", the creature the trigger is about. The engine's `requireBlockOf`. Not read: "attacks" or "blocks"
 * without "it", another pronoun, a different span, a subject that is not one target creature.
 */
export const EFFECT_HAVE_TARGET_BLOCK_IT = defineRule<Clauses>({
  id: BLOCK_IT_ID,
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 115.1 (Targets)',
    'CR 603.5 (Handling Triggered Abilities)',
  ],
  examples: ['have target creature block it this turn if able'],
  rejects: [
    'have target creature block this turn if able',
    'have target creature block it this combat if able',
    'have target creature block ~ this turn if able',
    'have target creature block it if able',
    'have it block target creature this turn if able',
    'have target creature attack it this turn if able',
  ],
  parse: single(
    BLOCK_IT_ID,
    sequence(
      literal('have '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) => n.rule === 'noun.target-permanent',
      ),
      // "It" is read here and not as a noun: the pronoun is the creature the trigger is about, not the target the sentence just named.
      pattern(/ block it this turn if able(?![\p{L}\p{N}])/iu),
    ),
    ([, objects]) => ({ verb: 'requireBlockOf', args: { objects } }),
  ),
});

const BLOCKS_IT_ID = 'effect.target-blocks-it';

/**
 * "Up to one target creature blocks it this combat if able." (Fighter Class): the target creature is required to block the attacking creature the trigger is about. Not read: "this turn",
 * "~", a subject that is not a target creature.
 */
export const EFFECT_TARGET_BLOCKS_IT = defineRule<Clauses>({
  id: BLOCKS_IT_ID,
  family: 'effect',
  leading: ['up', 'target'],
  cites: ['CR 509.1c (Declare Blockers Step)', 'CR 115.1 (Targets)'],
  examples: [
    'up to one target creature blocks it this combat if able',
    'target creature blocks it this combat if able',
  ],
  rejects: [
    'up to one target creature blocks it this turn if able',
    'up to one target creature blocks ~ this combat if able',
    'up to one target creature blocks this combat if able',
    'up to one target creature attacks it this combat if able',
  ],
  parse: single(
    BLOCKS_IT_ID,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) => n.rule === 'noun.target-permanent',
      ),
      pattern(/ blocks it this combat if able(?![\p{L}\p{N}])/iu),
    ),
    ([objects]) => ({ verb: 'blocksTheAttacker', args: { objects } }),
  ),
});

export const BLOCK_LIMIT_EFFECT_RULES = [
  EFFECT_LIMIT_BLOCKERS,
  EFFECT_HAVE_TARGET_BLOCK_IT,
  EFFECT_TARGET_BLOCKS_IT,
];
