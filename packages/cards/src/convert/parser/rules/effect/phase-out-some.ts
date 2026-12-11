/**
 * Effect rule of Change of Plans: "You may have any number of them phase out." (CR 702.26a, 608.2d, 115.1): after an instruction about several targets, the controller chooses none, some
 * or all of those targets that are still on the battlefield, as the sentence resolves (after the earlier instruction was done, ruling 2022-04-29), and they phase out. The engine's
 * `chooseObjects` with `fromTarget`, then `phaseOut` of what was chosen (`lower/phase-out-some.ts`).
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.phase-out-any-number-of-them';

/**
 * `effect.phase-out-any-number-of-them`: "you may have any number of them phase out", the words after an instruction that named several targets. Not read: another number ("up to two of
 * them"), another object than "them", "phase in", "have each of them", a following instruction in the same sentence.
 */
export const EFFECT_PHASE_OUT_ANY_NUMBER_OF_THEM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'have'],
  cites: [
    'CR 702.26a (Phasing)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 115.1 (Targets)',
  ],
  examples: ['you may have any number of them phase out', 'have any number of them phase out'],
  rejects: [
    'you may have up to two of them phase out',
    'you may have any number of them phase in',
    'you may have any number of them phases out',
    'you may have them phase out',
    'you may have any number of those creatures phase out',
    'you may have any number of them phase out and draw a card',
    'you have any number of them phase out',
    'you may have any number of it phase out',
  ],
  parse: single(
    ID,
    pattern(/(?:you may )?have any number of them phase out(?![\p{L}\p{N}])(?! (?:and|then))/iu),
    () => ({ verb: 'phaseOutAnyNumberOfThem', args: {} }),
  ),
});

export const PHASE_OUT_SOME_EFFECT_RULES = [EFFECT_PHASE_OUT_ANY_NUMBER_OF_THEM];
