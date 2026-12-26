/**
 * Lowerings of Rise and Shine (CR 611.2a, 613.1d, 613.4b, 608.2c): the noncreature artifact becomes a 0/0 artifact creature for good, and the counters of the next sentence go on the
 * artifacts that did.
 */
import type { TargetSpec } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, eachObject, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const BECOME_ARTIFACT_CREATURE: Lowering<IrClause, Effects> = {
  head: 'becomeArtifactCreature',
  id: 'lower.become-artifact-creature',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    return eachObject(clause, ctx, (objects) => ({
      kind: 'setTypes',
      objects,
      types: ['artifact', 'creature'],
      additive: true,
      basePt: { power: 0, toughness: 0 },
      duration: 'permanent',
      remember: true,
    }));
  },
};

/**
 * "If it's not a creature, it becomes a 0/0 Robot artifact creature." (Tezzeret, Cruel Captain): only right after an instruction on one target, which "it" is.
 */
const NOT_A_CREATURE_BECOMES_ROBOT: Lowering<IrClause, Effects> = {
  head: 'becomeRobotIfNotCreature',
  id: 'lower.not-a-creature-becomes-robot',
  needs: ['effect:conditional', 'condition:objectMatches', 'effect:setTypes'],
  lower(clause, ctx) {
    const [target, ...more] = ctx.targets;
    if (ctx.lastEffectKind !== 'addCounters' || target === undefined || more.length > 0) {
      return failure(clause);
    }
    const it = { kind: 'target', id: target.id } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'objectMatches', of: it, filter: { notTypes: ['creature'] } },
          effect: {
            kind: 'setTypes',
            objects: it,
            types: ['artifact', 'creature'],
            subtypes: ['Robot'],
            additive: true,
            basePt: { power: 0, toughness: 0 },
            duration: 'permanent',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

const COUNTERS_ON_BECAME_CREATURE: Lowering<IrClause, Effects> = {
  head: 'countersOnBecameCreature',
  id: 'lower.counters-on-became-creature',
  needs: ['effect:addCounters', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'setTypes') return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        { kind: 'addCounters', objects: { kind: 'moved' }, counter: '+1/+1', count: count.value },
      ],
      rule: clause.rule,
    };
  },
};

/** "Return target artifact card ... if its mana value is less than or equal to their total power" (Vulpine Harvester): a conditional return. */
const RETURN_WITHIN_TOTAL_POWER: Lowering<IrClause, Effects> = {
  head: 'returnWithinTotalPower',
  id: 'lower.return-within-total-power',
  needs: [
    'effect:conditional',
    'effect:moveToZone',
    'condition:manaValueAtMostAmount',
    'amount:attackersTotalPower',
  ],
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(objects, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: {
            kind: 'manaValueAtMostAmount',
            of: ref.value,
            amount: { kind: 'attackersTotalPower' },
          },
          effect: {
            kind: 'moveToZone',
            objects: ref.value,
            to: 'battlefield',
            controller: 'you',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Each other artifact you control becomes a copy of that artifact" (Masterful Replication): "that artifact" is the one target chosen before, and "other" is other than it. */
const COPIES_OF_CHOSEN_ARTIFACT: Lowering<IrClause, Effects> = {
  head: 'becomeCopiesOfChosenArtifact',
  id: 'lower.become-copies-of-chosen-artifact',
  needs: ['effect:becomeCopy', 'selector:each', 'selector:target', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const [spec, ...more] = ctx.targets;
    if (spec === undefined || more.length > 0 || clause.duration?.scope !== 'untilEndOfTurn') {
      return failure(clause);
    }
    if (spec.what.kind !== 'object' || spec.what.filter.types?.join() !== 'artifact') {
      return failure(clause);
    }
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'becomeCopy',
        objects,
        of: { kind: 'target', id: spec.id },
        duration: 'untilEndOfTurn',
      }),
      'objects',
    );
    if (!lowered.ok) return lowered;
    const [only] = lowered.value;
    if (only?.kind !== 'becomeCopy' || only.objects.kind !== 'each') return failure(clause);
    const { other: _source, ...filter } = only.objects.filter;
    return {
      ok: true,
      value: [
        { ...only, objects: { kind: 'each', filter, except: { kind: 'target', id: spec.id } } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * Rashmi and Ragavan: a Treasure first (so `moved` stays the exiled card), the top card of a target opponent's library, the free cast of a spell under the number of your
 * artifacts (read now, the Treasure counted), and for a card not cast that way the permission to cast it this turn (CR 608.2g).
 */
const EXILE_OPPONENT_TOP_TREASURE_CAST: Lowering<IrClause, Effects> = {
  head: 'exileOpponentTopTreasureCast',
  id: 'lower.exile-opponent-top-treasure-cast',
  needs: [
    'effect:createToken',
    'token:Treasure',
    'effect:exileTop',
    'effect:castFree',
    'ability:castFreeManaValueBelow',
    'effect:mayPlay',
    'selector:moved',
    'amount:countOf',
  ],
  lower(clause, ctx) {
    if (ctx.targets.length > 0) return failure(clause);
    const opponent: TargetSpec = { id: 't1', what: { kind: 'player', filter: 'opponent' } };
    ctx.targets.push(opponent);
    return {
      ok: true,
      value: [
        { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
        { kind: 'exileTop', count: 1, from: { kind: 'target', id: 't1' } },
        {
          kind: 'castFree',
          objects: { kind: 'moved' },
          manaValueBelow: {
            kind: 'countOf',
            filter: { zone: 'battlefield', types: ['artifact'], controller: 'you' },
          },
        },
        { kind: 'mayPlay', objects: { kind: 'moved' }, castOnly: true, lasts: 'endOfTurn' },
      ],
      rule: clause.rule,
    };
  },
};

export const TEN_MOM_LOWERINGS = [
  BECOME_ARTIFACT_CREATURE,
  COUNTERS_ON_BECAME_CREATURE,
  NOT_A_CREATURE_BECOMES_ROBOT,
  RETURN_WITHIN_TOTAL_POWER,
  COPIES_OF_CHOSEN_ARTIFACT,
  EXILE_OPPONENT_TOP_TREASURE_CAST,
];
