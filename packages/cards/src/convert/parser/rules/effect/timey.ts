/**
 * Effect rules of the phasing cards of Doctor Who (CR 702.26). Each rule is one phrase; the lowerings are in `lower/timey.ts`.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, operands, single } from './operands';

/**
 * `effect.phase-out-until-source-leaves`: "it phases out until ~ leaves the battlefield", "those creatures phase out until ~ leaves the battlefield" (The Moment, Out of Time;
 * CR 702.26a, 610.3): the permanents stay phased out until the permanent with the ability leaves the battlefield. The engine's `phaseOut` with `until`. Not read: a target of
 * its own ("target creature phases out until ...", Oubliette's rule), another duration, a tap rider.
 */
export const EFFECT_PHASE_OUT_UNTIL_SOURCE_LEAVES = defineRule<Clauses>({
  id: 'effect.phase-out-until-source-leaves',
  family: 'effect',
  leading: ['it', 'those'],
  cites: ['CR 702.26a (Phasing)', 'CR 610.3 (Continuous Effects)'],
  examples: [
    'it phases out until ~ leaves the battlefield',
    'those creatures phase out until ~ leaves the battlefield',
  ],
  rejects: [
    'it phases out until end of turn',
    'it phases out until ~ leaves',
    'those creatures phase out until ~ leaves the battlefield and draw a card',
    'it phases in until ~ leaves the battlefield',
  ],
  parse: single(
    'effect.phase-out-until-source-leaves',
    satisfy(
      sequence(
        operands(['noun.it', 'noun.those-creatures'], 'effect.phase-out-until-source-leaves'),
        pattern(/ phases? out until ~ leaves the battlefield(?![\p{L}\p{N}])/iu),
      ),
      ([noun]) => noun.kind === 'noun',
    ),
    ([objects]) => ({ verb: 'phaseOutUntilSourceLeaves', args: { objects } }),
  ),
});

/**
 * `effect.untap-all-then-phase-out`: "untap all creatures, then those creatures phase out until ~ leaves the battlefield" (Out of Time; CR 702.26a, 610.3). One rule, because
 * "those creatures" are the ones just untapped, which are all of them (no time passes between the two instructions). Not read: another group, another duration.
 */
export const EFFECT_UNTAP_ALL_THEN_PHASE_OUT = defineRule<Clauses>({
  id: 'effect.untap-all-then-phase-out',
  family: 'effect',
  leading: ['untap'],
  cites: ['CR 702.26a (Phasing)', 'CR 610.3 (Continuous Effects)'],
  examples: ['untap all creatures, then those creatures phase out until ~ leaves the battlefield'],
  rejects: [
    'untap all creatures',
    'untap all permanents, then those permanents phase out until ~ leaves the battlefield',
    'untap all creatures, then those creatures phase out until end of turn',
    'tap all creatures, then those creatures phase out until ~ leaves the battlefield',
  ],
  parse: single(
    'effect.untap-all-then-phase-out',
    spanned(
      pattern(
        /untap all creatures, then those creatures phase out until ~ leaves the battlefield(?![\p{L}\p{N}])/iu,
      ),
    ),
    () => ({ verb: 'untapAllThenPhaseOut', args: {} }),
  ),
});

export const TIMEY_EFFECT_RULES = [
  EFFECT_PHASE_OUT_UNTIL_SOURCE_LEAVES,
  EFFECT_UNTAP_ALL_THEN_PHASE_OUT,
];
