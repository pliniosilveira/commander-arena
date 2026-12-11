/**
 * Lowering of "That creature's controller gains control of one of those lands of their choice and untaps it." (Turf War; CR 603.4, 608.2d, 613.1b, 611.2a, 701.26a): after the intervening
 * "if" counted the permanents of the player the combat damage was dealt to, the controller of the creature that dealt it chooses one of them as this resolves (the engine's
 * `chooseObjects` with that controller as the `chooser`), gains control of it with no duration (`gainControl` with `player`, CR 611.2a) and untaps it.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CHOSEN_ID = 'those-permanent';

const SUBJECT_CONTROLLER_GAINS_ONE_OF_THOSE: Lowering<IrClause, Effects> = {
  head: 'subjectControllerGainsOneOfThose',
  id: 'lower.subject-controller-gains-one-of-those',
  needs: [
    'effect:chooseObjects',
    'selector:chooseObjectsChooser',
    'selector:chosen',
    'effect:gainControl',
    'effect:untap',
    'selector:controllerOf',
    'selector:triggerSubject',
  ],
  lower(clause, ctx) {
    // "Those lands" are the ones the intervening "if" counted, of the player the event is about; no such condition, no such lands.
    if (ctx.thoseControlled === null || ctx.thatPlayer?.selector.kind !== 'triggerPlayer') {
      return failure(clause);
    }
    const controller = { kind: 'controllerOf', of: { kind: 'triggerSubject' } } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: CHOSEN_ID,
          filter: { ...ctx.thoseControlled, zone: 'battlefield' },
          count: 1,
          exactly: true,
          chooser: controller,
        },
        {
          kind: 'gainControl',
          objects: { kind: 'chosen', id: CHOSEN_ID },
          player: controller,
          duration: 'permanent',
        },
        { kind: 'untap', objects: { kind: 'chosen', id: CHOSEN_ID } },
      ],
      rule: clause.rule,
    };
  },
};

export const TURF_WAR_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SUBJECT_CONTROLLER_GAINS_ONE_OF_THOSE,
];
