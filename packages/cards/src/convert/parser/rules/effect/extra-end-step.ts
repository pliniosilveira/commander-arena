/**
 * "There is an additional end step after this step" (Y'shtola Rhul; CR 500.9, 513.1). The engine's `extraEndStep`. Not read: another step or phase, "after that step", a number of steps.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_EXTRA_END_STEP = defineRule<Clauses>({
  id: 'effect.extra-end-step',
  family: 'effect',
  leading: ['there'],
  cites: ['CR 500.9 (General)', 'CR 513.1 (End Step)'],
  examples: ['there is an additional end step after this step'],
  rejects: [
    'there is an additional upkeep step after this step',
    'there is an additional end step after this phase',
    'there are two additional end steps after this step',
    'there is an additional end step',
  ],
  parse: single(
    'effect.extra-end-step',
    pattern(new RegExp(`there is an additional end step after this step${BOUNDARY}`, 'iu')),
    () => ({ verb: 'extraEndStep', args: {} }),
  ),
});

export const EXTRA_END_STEP_EFFECT_RULES = [EFFECT_EXTRA_END_STEP];
