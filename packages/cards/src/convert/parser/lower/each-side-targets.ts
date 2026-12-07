/**
 * Lowerings of the two-sided choice of targets (Mogg Assassin; CR 601.2c, 602.2b, 109.4): "You choose target creature an opponent controls, and that opponent chooses target creature" gives
 * the ability two target slots (the second chosen by the controller of the first one's target) and no effect; "destroy the creature you chose" and "destroy the creature your opponent
 * chose" are about those slots. A "destroy ... chose" with no such sentence before it is refused (never guessed), and so is the sentence on a spell or a triggered ability.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** "You choose target creature an opponent controls, and that opponent chooses target creature": two slots, the second `chosenByControllerOf` the first. */
const CHOOSE_TARGETS_EACH_SIDE: Lowering<IrClause, Effects> = {
  head: 'chooseTargetsEachSide',
  id: 'lower.choose-targets-each-side',
  needs: ['selector:target', 'ability:targetChosenByControllerOf'],
  lower(clause, ctx) {
    // CR 602.2b: only an activated ability announces its targets for another player to choose; and only once (the sentence names the two slots).
    if (ctx.owner !== 'ability' || ctx.triggeredBody || ctx.targets.length > 0) {
      return failure(clause);
    }
    ctx.targets.push(
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
        },
      },
      {
        id: 't2',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        chosenByControllerOf: 't1',
      },
    );
    ctx.eachSideTargets = true;
    return { ok: true, value: [], rule: clause.rule };
  },
};

/** "Destroy the creature you chose" (the first slot) or "destroy the creature your opponent chose" (the second): the destroy of that slot's target. */
const destroyChosen = (head: string, slot: 't1' | 't2'): Lowering<IrClause, Effects> => ({
  head,
  id: `lower.${head}`,
  needs: ['effect:destroy', 'selector:target'],
  lower(clause, ctx) {
    if (!ctx.eachSideTargets) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'destroy', objects: { kind: 'target', id: slot } }],
      rule: clause.rule,
    };
  },
});

export const EACH_SIDE_TARGET_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_TARGETS_EACH_SIDE,
  destroyChosen('destroyCreatureYouChose', 't1'),
  destroyChosen('destroyCreatureOpponentChose', 't2'),
];
