/**
 * Lowerings of the Counter Intelligence deck, group 3 (copies, permanents that become creatures for good, and the permanents a proliferate gave counters to; CR 707.2, 613.1d, 701.34a,
 * 702.26a).
 */
import type { Ability, CardType, Effect } from '@commander-arena/engine';
import type { IrClause, IrQuotedAbility } from '../ir/types';
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import type { FeatureRef } from './features';
import { objectRefOf } from './nouns';
import { lowerQuotedGrantedAbility } from './quoted-ability';
import type { Lowering } from './types';

/** The id the permanents a proliferate gave counters to are chosen under (the choice and the phasing out are one sentence pair). */
const PROLIFERATED = 'proliferated';

/**
 * "~ becomes a copy of target nontoken artifact you control with mana value X" (The Mycosynth Gardens, CR 707.2, 611.2a): the engine's `becomeCopy` of the permanent with the
 * ability, of the target, for good (a layer 1 effect with no duration), or, for "... until end of turn" (Mirage Mirror), until end of turn, or, for "Until your next turn, ..." and
 * "..., except it's 7/5" (Volrath, the Shapestealer; CR 500.1, 707.9b, 707.9d), until your next turn with the power and toughness the exception gives.
 */
const BECOME_COPY_OF_TARGET: Lowering<IrClause, Effects> = {
  head: 'becomeCopyOfTarget',
  id: 'lower.become-copy-of-target',
  needs: ['effect:becomeCopy', 'selector:target', 'selector:this', 'duration:untilYourNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (objects?.kind !== 'noun' || of?.kind !== 'noun') return failure(clause);
    // Volrath (CR 611.2a, 500.1): a leading "Until your next turn, ..." is the duration of the clause, never together with the trailing "until end of turn" of Mirage Mirror.
    if (clause.duration !== undefined) {
      if (clause.duration.scope !== 'untilYourNextTurn' || clause.args.duration !== undefined) {
        return failure(clause);
      }
    }
    // Volrath (CR 707.9b, 707.9d): "..., except it's 7/5": the copy has this power and toughness whatever the original has.
    const size = arg(clause, 'basePt');
    if (size !== undefined && size.kind !== 'basePt') return failure(clause);
    if (
      size?.kind === 'basePt' &&
      (size.x === true || size.amount !== undefined || size.fromSource === true)
    ) {
      return failure(clause);
    }
    const self = objectRefOf(objects, ctx);
    if (!self.ok) return self;
    if (self.value.kind !== 'this') return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    if (source.value.kind !== 'target') return failure(clause);
    // Aurora Shifter (CR 707.9b): "..., except it has this ability and \"...\"": the resolving ability (of a permanent) and the quoted one are the copy's too.
    const keeps = clause.args.thisAbility?.kind === 'flag';
    if (keeps && ctx.owner !== 'ability') return failure(clause);
    const quoted = clause.args.quoted;
    let abilities: Ability[] | null = null;
    if (quoted !== undefined) {
      if (quoted.kind !== 'quoted') return failure(clause);
      const granted = lowerQuotedGrantedAbility(quoted as IrQuotedAbility, clause, ctx);
      if (!granted.ok) return granted;
      abilities = [granted.value];
    }
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          // Mirage Mirror (CR 611.2, 514.2): "until end of turn", Volrath (CR 500.1): "until your next turn", else for good.
          duration:
            clause.duration?.scope === 'untilYourNextTurn'
              ? 'untilYourNextTurn'
              : clause.args.duration?.kind === 'flag'
                ? 'untilEndOfTurn'
                : 'permanent',
          ...(size?.kind === 'basePt'
            ? { setPt: { power: size.power, toughness: size.toughness } }
            : {}),
          ...(abilities === null ? {} : { abilities }),
          ...(keeps ? { withThisAbility: true as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "any number of target noncreature artifacts you control become 3/3 artifact creatures" (Depthshaker Titan, CR 205.1b, 613.1d, 613.4b, 611.2a): the engine's additive `setTypes` of the
 * targets with their base power and toughness, for good.
 */
const BECOME_CREATURES_FOR_GOOD: Lowering<IrClause, Effects> = {
  head: 'becomeCreaturesForGood',
  id: 'lower.become-creatures-for-good',
  needs: ['effect:setTypes', 'selector:target'],
  lower(clause, ctx) {
    const types = arg(clause, 'types');
    const base = arg(clause, 'basePt');
    if (types?.kind !== 'typeList' || base?.kind !== 'basePt' || types.cardTypes === undefined) {
      return failure(clause);
    }
    return eachObject(
      clause,
      ctx,
      (objects): Effect => ({
        kind: 'setTypes',
        objects,
        types: types.cardTypes as CardType[],
        additive: true,
        basePt: { power: base.power, toughness: base.toughness },
        duration: 'permanent',
      }),
    );
  },
};

/**
 * "choose any number of permanents you control that had a counter put on them this way" (Ripples of Potential, CR 701.34a, 608.2d): right after a proliferate, the engine's
 * `chooseObjects` among the permanents it gave counters to (`moved`) that the controller controls, any number of them.
 */
const CHOOSE_PROLIFERATED: Lowering<IrClause, Effects> = {
  head: 'chooseProliferated',
  id: 'lower.choose-proliferated',
  needs: ['effect:chooseObjects', 'effect:proliferate', 'selector:chosen', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'proliferate') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: PROLIFERATED,
          filter: { controller: 'you' },
          count: 1,
          anyNumber: true,
          fromMoved: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Those permanents phase out" (CR 702.26a): the engine's `phaseOut` of the permanents the choice before it made. */
const PHASE_OUT_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'phaseOutChosen',
  id: 'lower.phase-out-chosen',
  needs: ['effect:phaseOut', 'selector:chosen'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'chooseObjects') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'phaseOut', objects: { kind: 'chosen', id: PROLIFERATED } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Target Shapeshifter becomes a copy of target creature until your next turn" (Shapesharer, CR 707.2, 611.2a, 500.1): the engine's `becomeCopy` of the first target, of the second, until
 * your next turn or until end of turn.
 */
const TARGET_BECOMES_COPY: Lowering<IrClause, Effects> = {
  head: 'targetBecomesCopy',
  id: 'lower.target-becomes-copy',
  needs: ['effect:becomeCopy', 'selector:target', 'duration:untilYourNextTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (objects?.kind !== 'noun' || of?.kind !== 'noun') return failure(clause);
    const scope = clause.duration?.scope;
    if (scope !== 'untilYourNextTurn' && scope !== 'untilEndOfTurn') return failure(clause);
    const who = objectRefOf(objects, ctx);
    if (!who.ok) return who;
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    if (who.value.kind !== 'target' || source.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'becomeCopy', objects: who.value, of: source.value, duration: scope }],
      rule: clause.rule,
    };
  },
};

export const COUNTER_INTELLIGENCE_G3_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_OF_TARGET,
  TARGET_BECOMES_COPY,
  BECOME_CREATURES_FOR_GOOD,
  CHOOSE_PROLIFERATED,
  PHASE_OUT_CHOSEN,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const COUNTER_INTELLIGENCE_G3_NEEDS: readonly FeatureRef[] = [
  'effect:becomeCopy',
  'duration:untilYourNextTurn',
  'selector:target',
  'selector:this',
  'effect:setTypes',
  'effect:chooseObjects',
  'effect:proliferate',
  'selector:chosen',
  'selector:moved',
  'effect:phaseOut',
];
