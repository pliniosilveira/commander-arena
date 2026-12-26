/** Lowerings of `rules/effect/timey.ts`: the phasing cards of Doctor Who. */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject } from './clauses';
import type { Lowering } from './types';

/** "It phases out until ~ leaves the battlefield" (CR 702.26a, 610.3): `phaseOut` with `until`. */
const PHASE_OUT_UNTIL_SOURCE_LEAVES: Lowering<IrClause, Effects> = {
  head: 'phaseOutUntilSourceLeaves',
  id: 'lower.phase-out-until-source-leaves',
  needs: ['effect:phaseOut'],
  lower: (clause, ctx) =>
    eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'phaseOut', objects, until: 'sourceLeaves' }),
      'objects',
      {},
    ),
};

/** "Untap all creatures, then those creatures phase out until ~ leaves the battlefield" (Out of Time; CR 702.26a, 610.3). */
const UNTAP_ALL_THEN_PHASE_OUT: Lowering<IrClause, Effects> = {
  head: 'untapAllThenPhaseOut',
  id: 'lower.untap-all-then-phase-out',
  needs: ['effect:untap', 'effect:phaseOut'],
  lower: (clause) => {
    const all = { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } } as const;
    return {
      ok: true,
      value: [
        { kind: 'untap', objects: all },
        { kind: 'phaseOut', objects: all, until: 'sourceLeaves' },
      ],
      rule: clause.rule,
    };
  },
};

/** "Players gain hexproof until end of turn" (CR 702.11b): the engine's `grantPlayerHexproof` of every player. */
const PLAYERS_GAIN_HEXPROOF: Lowering<IrClause, Effects> = {
  head: 'playersGainHexproof',
  id: 'lower.players-gain-hexproof',
  needs: ['effect:grantPlayerHexproof', 'duration:untilEndOfTurn'],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'grantPlayerHexproof', player: { kind: 'eachPlayer' }, duration: 'untilEndOfTurn' },
    ],
    rule: clause.rule,
  }),
};

/** "Players can't lose life this turn and players can't lose the game or win the game this turn" (CR 101.2): the engine's `playerCantLose` of every player. */
const PLAYERS_CANT_LOSE: Lowering<IrClause, Effects> = {
  head: 'playersCantLose',
  id: 'lower.players-cant-lose',
  needs: ['effect:playerCantLose'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'playerCantLose',
        player: { kind: 'eachPlayer' },
        what: ['life', 'game', 'win'],
        duration: 'untilEndOfTurn',
      },
    ],
    rule: clause.rule,
  }),
};

/** "Whenever a creature you control deals combat damage to a player this turn, time travel." (CR 603.7): the engine's `delayedCombatDamageTurn` of a `timeTravel`. */
const DELAYED_COMBAT_TIME_TRAVEL: Lowering<IrClause, Effects> = {
  head: 'delayedCombatTimeTravel',
  id: 'lower.delayed-combat-time-travel',
  needs: ['effect:delayedCombatDamageTurn', 'effect:timeTravel'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'delayedCombatDamageTurn',
        filter: { types: ['creature'], controller: 'you' },
        effect: { kind: 'timeTravel' },
      },
    ],
    rule: clause.rule,
  }),
};

/** "You get an additional upkeep step after this step." (The Ninth Doctor, CR 500.9): the engine's `extraBeginningPhase` of an upkeep step, after the step. */
const ADDITIONAL_UPKEEP_AFTER_STEP: Lowering<IrClause, Effects> = {
  head: 'additionalUpkeepAfterStep',
  id: 'lower.additional-upkeep-after-step',
  needs: ['effect:extraBeginningPhase'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'extraBeginningPhase', upkeepOnly: true, afterStep: true }],
    rule: clause.rule,
  }),
};

export const TIMEY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ADDITIONAL_UPKEEP_AFTER_STEP,
  DELAYED_COMBAT_TIME_TRAVEL,
  PLAYERS_GAIN_HEXPROOF,
  PLAYERS_CANT_LOSE,
  PHASE_OUT_UNTIL_SOURCE_LEAVES,
  UNTAP_ALL_THEN_PHASE_OUT,
];
