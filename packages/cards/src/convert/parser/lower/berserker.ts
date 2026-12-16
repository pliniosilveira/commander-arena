/**
 * Lowerings of Berserker's Frenzy (CR 509.1, 509.1c, 706.3): "Choose any number of creatures." (the "They block this turn if able." after it is the existing `lower.restrict`, which names the
 * creatures chosen) and "You choose which creatures block this turn and how those creatures block." (and, Master Warcraft's, "You choose which creatures attack this turn."). The roll and the table around them are `lower.roll-die` and the die table of
 * `lower/sentences.ts`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/** "Choose any number of creatures": the engine's `chooseObjects` of creatures, any number, whoever controls them; "they" of the sentence after names them (`chosenObjectRefs`). */
const CHOOSE_ANY_CREATURES: Lowering<IrClause, Effects> = {
  head: 'chooseAnyCreatures',
  id: 'lower.choose-any-creatures',
  needs: ['effect:chooseObjects', 'selector:chosen'],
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
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "You choose which creatures attack this turn" (Master Warcraft, CR 508.1, 508.1a): the engine's `controlAttacks`. */
const CONTROL_ATTACKS: Lowering<IrClause, Effects> = {
  head: 'controlAttacks',
  id: 'lower.control-attacks',
  needs: ['effect:controlAttacks'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'controlAttacks' }], rule: clause.rule };
  },
};

/** "You choose which creatures block this turn and how those creatures block": the engine's `controlBlocks`. */
const CONTROL_BLOCKS: Lowering<IrClause, Effects> = {
  head: 'controlBlocks',
  id: 'lower.control-blocks',
  needs: ['effect:controlBlocks'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'controlBlocks' }], rule: clause.rule };
  },
};

/** "You choose which creatures block this combat and how those creatures block" (Odric, Master Tactician): `controlBlocks` for this combat only. */
const CONTROL_BLOCKS_COMBAT: Lowering<IrClause, Effects> = {
  head: 'controlBlocksCombat',
  id: 'lower.control-blocks-combat',
  needs: ['effect:controlBlocks'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'controlBlocks', duration: 'combat' }],
      rule: clause.rule,
    };
  },
};

export const BERSERKER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_ANY_CREATURES,
  CONTROL_ATTACKS,
  CONTROL_BLOCKS,
  CONTROL_BLOCKS_COMBAT,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const BERSERKER_NEEDS: readonly FeatureRef[] = [
  'effect:chooseObjects',
  'selector:chosen',
  'effect:controlBlocks',
  'effect:controlAttacks',
];
