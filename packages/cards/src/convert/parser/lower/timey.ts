/** Lowerings of `rules/effect/timey.ts`: the phasing cards of Doctor Who. */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, eachObject, failure, operand } from './clauses';
import { lowerFilter, objectSelectorOf } from './nouns';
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
    value: [
      {
        kind: 'extraBeginningPhase',
        upkeepOnly: true,
        afterStep: true,
        ...(clause.args.thatPlayer === undefined
          ? {}
          : { forPlayer: { kind: 'triggerPlayer' as const } }),
      },
    ],
    rule: clause.rule,
  }),
};

/** "Exile cards from the top of your library until you exile a legendary card. You may play that card for as long as ~ remains on the battlefield. ..." (CR 611.2b, 401.4). */
const EXILE_UNTIL_LEGENDARY_PLAY: Lowering<IrClause, Effects> = {
  head: 'exileUntilLegendaryPlay',
  id: 'lower.exile-until-legendary-play',
  needs: ['effect:exileUntilFound', 'effect:mayPlay', 'selector:moved'],
  lower: (clause, ctx) =>
    ctx.owner !== 'ability'
      ? failure(clause)
      : {
          ok: true,
          value: [
            {
              kind: 'exileUntilFound',
              players: { kind: 'you' },
              filter: { supertypes: ['legendary'] },
              restToBottom: true,
            },
            { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'whileSourceRemains' },
          ],
          rule: clause.rule,
        },
};

/** "Choose up to three Doctors. You may exile all other creatures. If you do, ~ deals 13 damage to you." (CR 608.2c, 608.2d): `chooseObjects`, then a `may`. */
const CHOOSE_THEN_EXILE_OTHERS: Lowering<IrClause, Effects> = {
  head: 'chooseThenExileOthers',
  id: 'lower.choose-then-exile-others',
  needs: [
    'effect:chooseObjects',
    'effect:may',
    'effect:exile',
    'effect:conditional',
    'effect:dealDamage',
  ],
  lower: (clause, ctx) => {
    const chosen = operand(clause, 'chosen');
    const count = amountArg(clause, 'count', ctx);
    const damage = amountArg(clause, 'damage', ctx);
    if (chosen === undefined || chosen.kind !== 'noun' || !count.ok || !damage.ok) {
      return failure(clause);
    }
    if (typeof count.value !== 'number') return failure(clause);
    const filter = lowerFilter(chosen);
    if (!filter.ok) return filter;
    const creature = { types: ['creature'], zone: 'battlefield' } as const;
    const id = 'chosenNotExiled';
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id,
          filter: { ...filter.value, types: ['creature'], zone: 'battlefield' },
          count: count.value,
        },
        {
          kind: 'may',
          effect: {
            kind: 'exile',
            objects: { kind: 'each', filter: creature, except: { kind: 'chosen', id } },
          },
        },
        // "If you do" (CR 608.2c): the damage follows the choice to exile.
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: { kind: 'dealDamage', amount: damage.value, to: { kind: 'you' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Untap another target nonland permanent, then it phases out. It can't phase in for as long as ~ remains tapped. ..." (The Pandorica, CR 702.26, 611.2b, 603.7). */
const UNTAP_THEN_PHASE_OUT_WHILE_TAPPED: Lowering<IrClause, Effects> = {
  head: 'untapThenPhaseOutWhileTapped',
  id: 'lower.untap-then-phase-out-while-tapped',
  needs: ['effect:untap', 'effect:phaseOut', 'effect:phaseIn'],
  lower: (clause, ctx) => {
    const noun = operand(clause, 'objects');
    if (
      ctx.owner !== 'ability' ||
      noun === undefined ||
      noun.kind !== 'noun' ||
      noun.det !== 'target' ||
      !noun.other ||
      noun.filter.raw.toLowerCase() !== 'nonland permanent'
    ) {
      return failure(clause);
    }
    const selector = objectSelectorOf(noun, ctx);
    if (!selector.ok) return selector;
    return {
      ok: true,
      value: [
        { kind: 'untap', objects: selector.value },
        { kind: 'phaseOut', objects: selector.value, until: 'whileSourceTapped' },
      ],
      rule: clause.rule,
    };
  },
};

export const TIMEY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  UNTAP_THEN_PHASE_OUT_WHILE_TAPPED,
  EXILE_UNTIL_LEGENDARY_PLAY,
  CHOOSE_THEN_EXILE_OTHERS,
  ADDITIONAL_UPKEEP_AFTER_STEP,
  DELAYED_COMBAT_TIME_TRAVEL,
  PLAYERS_GAIN_HEXPROOF,
  PLAYERS_CANT_LOSE,
  PHASE_OUT_UNTIL_SOURCE_LEAVES,
  UNTAP_ALL_THEN_PHASE_OUT,
];
