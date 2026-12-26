/**
 * The lowerings of `rules/effect/cyberman.ts` (CR 708.2, 708.3): the engine's `turnFaceDown`, `putTopFaceDown` and `moveToZone` with `faceDownAs` of a Cyberman.
 */
import type { Effect, ObjectSelector } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering, LowerResult } from './types';

const ok = (clause: IrClause, value: readonly Effect[]): LowerResult<Effects> => ({
  ok: true,
  value: [...value],
  rule: clause.rule,
});

const numberOf = (clause: IrClause): number => {
  const count = arg(clause, 'count');
  return count?.kind === 'number' ? count.value : 0;
};

type MoveToZone = Extract<Effect, { kind: 'moveToZone' }>;

const enter = (objects: ObjectSelector): Effect => ({
  kind: 'moveToZone',
  objects,
  to: 'battlefield',
  controller: 'you',
  faceDownAs: 'cyberman',
});

const TURN_CYBERMAN: Lowering<IrClause, Effects> = {
  head: 'turnCyberman',
  id: 'lower.turn-face-down-cyberman',
  needs: ['effect:turnFaceDown'],
  lower(clause, ctx) {
    return eachObject(
      clause,
      ctx,
      (objects): Effect => ({ kind: 'turnFaceDown', objects, as: 'cyberman' }),
      'objects',
      {},
    );
  },
};

const RETURN_CYBERMAN: Lowering<IrClause, Effects> = {
  head: 'returnCyberman',
  id: 'lower.return-face-down-tapped-cyberman',
  needs: ['effect:moveToZone', 'selector:triggerSubject'],
  lower(clause, ctx) {
    return eachObject(
      clause,
      ctx,
      // CR 400.7: after a death it is the card in the graveyard (D-230), not the permanent the trigger is about.
      (objects): Effect => ({
        ...(enter(
          objects.kind === 'triggerSubject' ? { kind: 'triggerCard' } : objects,
        ) as MoveToZone),
        tapped: true,
      }),
      'objects',
      { triggerSubject: true },
    );
  },
};

const PUT_TOP_CYBERMEN: Lowering<IrClause, Effects> = {
  head: 'putTopCybermen',
  id: 'lower.put-top-face-down-cyberman',
  needs: ['effect:putTopFaceDown'],
  lower(clause, ctx) {
    const who = arg(clause, 'who');
    if (who?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return ok(clause, [
      { kind: 'putTopFaceDown', player: player.value, count: numberOf(clause), as: 'cyberman' },
    ]);
  },
};

const PUT_MILLED_CYBERMEN: Lowering<IrClause, Effects> = {
  head: 'putMilledCybermen',
  id: 'lower.put-milled-face-down-cyberman',
  needs: ['effect:moveToZone', 'selector:movedMatching'],
  lower(clause) {
    return ok(clause, [enter({ kind: 'movedMatching', filter: { types: ['creature'] } })]);
  },
};

const PUT_EXILED_CYBERMEN: Lowering<IrClause, Effects> = {
  head: 'putExiledCybermen',
  id: 'lower.put-exiled-face-down-cyberman',
  needs: ['effect:moveToZone'],
  lower(clause) {
    return ok(clause, [enter({ kind: 'linkedExile', filter: { types: ['creature'] } })]);
  },
};

const MILL_EXILE_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'millExileGraveyard',
  id: 'lower.mill-then-exile-graveyard',
  needs: ['effect:mill', 'effect:exile'],
  lower(clause, ctx) {
    const who = arg(clause, 'who');
    if (who?.kind !== 'noun' || who.det !== 'target') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'target') return failure(clause);
    return ok(clause, [
      { kind: 'mill', player: player.value, count: numberOf(clause) },
      {
        kind: 'exile',
        objects: { kind: 'each', filter: { zone: 'graveyard', owner: player.value } },
        linked: true,
      },
    ]);
  },
};

export const CYBERMAN_LOWERINGS = [
  TURN_CYBERMAN,
  RETURN_CYBERMAN,
  PUT_TOP_CYBERMEN,
  PUT_MILLED_CYBERMEN,
  PUT_EXILED_CYBERMEN,
  MILL_EXILE_GRAVEYARD,
];
