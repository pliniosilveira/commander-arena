/**
 * `effect.flicker-end-step-creature-counter` (Teferi's Time Twist): the three sentences `segment-flickerform.ts` keeps together. The engine's `exile` and a `delayedTrigger` of a
 * `moveToZone` of `moved` with `withCounters` limited to a creature (`lower/planeswalker.ts`).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause, PERMANENT_OPERANDS, single } from './operands';

const ID = 'effect.flicker-end-step-creature-counter';

const RETURN_WITH_COUNTER =
  /\. return that card to the battlefield under its owner['’]s control at the beginning of the next end step\. if it enters as a creature, it enters with an additional \+1\/\+1 counter on it(?![\p{L}\p{N}])/iu;

export const EFFECT_FLICKER_END_STEP_CREATURE_COUNTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 400.7 (General)',
    'CR 614.1c (Replacement Effects)',
  ],
  examples: [
    "exile target permanent you control. Return that card to the battlefield under its owner's control at the beginning of the next end step. If it enters as a creature, it enters with an additional +1/+1 counter on it",
  ],
  rejects: [
    "exile target permanent you control. Return that card to the battlefield under its owner's control at the beginning of the next end step",
    'exile target permanent you control. Return that card to the battlefield under your control at the beginning of the next end step. If it enters as a creature, it enters with an additional +1/+1 counter on it',
    "exile target permanent you control. Return that card to the battlefield under its owner's control at the beginning of your next end step. If it enters as a creature, it enters with an additional +1/+1 counter on it",
    "exile target permanent you control. Return that card to the battlefield under its owner's control at the beginning of the next end step. If it enters as a creature, it enters with two additional +1/+1 counters on it",
  ],
  parse: single(
    ID,
    map(
      sequence(
        literal('exile '),
        family<IrNoun>('noun', { only: [...PERMANENT_OPERANDS] }),
        pattern(RETURN_WITH_COUNTER),
      ),
      ([, objects]) => ({ objects }),
    ),
    ({ objects }) => ({ verb: 'exileReturnNextEndStepCreatureCounter', args: { objects } }),
  ),
});
