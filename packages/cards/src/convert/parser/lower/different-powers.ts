/**
 * Lowerings of the creatures with different powers (CR 208.1, 608.2d): "Choose any number of creatures with different powers." (the sentence after it names the creatures chosen, as
 * `lower.choose-any-creatures` does) and Celestial Judgment's "For each different power among creatures on the battlefield, choose a creature with that power. Destroy each creature not
 * chosen this way." The engine's `chooseObjects` with `differentPowers`, and a `destroy` of each creature except the ones chosen.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/** The id the creatures chosen one for each power are remembered under: no other effect of the same ability names creatures this way. */
const PER_POWER = 'perPower';

const CHOOSE_CREATURES_DIFFERENT_POWERS: Lowering<IrClause, Effects> = {
  head: 'chooseCreaturesDifferentPowers',
  id: 'lower.choose-creatures-different-powers',
  needs: ['effect:chooseObjects', 'selector:chosen', 'selector:chooseObjectsDifferentPowers'],
  lower(clause, ctx) {
    const objects = clause.args.objects;
    if (objects?.kind !== 'noun' || objects.ref === undefined) return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    ctx.chosenObjectRefs.add(objects.ref);
    const effect: Effect = {
      kind: 'chooseObjects',
      id: objects.ref,
      filter: filter.value,
      count: 1,
      anyNumber: true,
      differentPowers: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const CHOOSE_CREATURE_PER_POWER: Lowering<IrClause, Effects> = {
  head: 'chooseCreaturePerPower',
  id: 'lower.choose-creature-per-power',
  needs: ['effect:chooseObjects', 'selector:chooseObjectsDifferentPowers'],
  lower(clause) {
    const effect: Effect = {
      kind: 'chooseObjects',
      id: PER_POWER,
      filter: { types: ['creature'] },
      count: 1,
      exactly: true,
      differentPowers: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const DESTROY_NOT_CHOSEN: Lowering<IrClause, Effects> = {
  head: 'destroyNotChosen',
  id: 'lower.destroy-not-chosen',
  needs: ['effect:destroy', 'selector:chosen'],
  lower(clause, ctx) {
    // Only the creatures the choice just before it left out.
    if (ctx.lastEffectKind !== 'chooseObjects') return failure(clause);
    const effect: Effect = {
      kind: 'destroy',
      objects: {
        kind: 'each',
        filter: { types: ['creature'] },
        except: { kind: 'chosen', id: PER_POWER },
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const DIFFERENT_POWERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_CREATURES_DIFFERENT_POWERS,
  CHOOSE_CREATURE_PER_POWER,
  DESTROY_NOT_CHOSEN,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const DIFFERENT_POWERS_NEEDS: readonly FeatureRef[] = [
  'effect:chooseObjects',
  'selector:chosen',
  'selector:chooseObjectsDifferentPowers',
  'effect:destroy',
];
