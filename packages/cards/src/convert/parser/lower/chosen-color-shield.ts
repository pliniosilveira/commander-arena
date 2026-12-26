/**
 * Lowering of "gains toxic N and hexproof from that color" and "can't be blocked by creatures of that color this turn" after "Choose a color." (CR 608.2d): the color is read
 * by the engine as each effect is made (`chosenColor`), so both need the choice before them in the same resolution (the lowering of the sentences refuses a choice nothing reads).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

export const SHIELD_FROM_CHOSEN_COLOR: Lowering<IrClause, Effects> = {
  head: 'shieldFromChosenColor',
  id: 'lower.shield-from-chosen-color',
  needs: ['effect:grantKeyword', 'keyword:toxic', 'duration:untilEndOfTurn'],
  lower(clause, ctx) {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number') return failure(clause);
    const toxic = count.value;
    const granted = eachObject(clause, ctx, (objects) => ({
      kind: 'grantKeyword',
      objects,
      keyword: { kind: 'toxic', count: toxic },
      duration: 'untilEndOfTurn',
    }));
    if (!granted.ok) return granted;
    const [first] = granted.value;
    if (first?.kind !== 'grantKeyword' || granted.value.length !== 1) return failure(clause);
    return {
      ...granted,
      value: [
        first,
        {
          ...first,
          keyword: { kind: 'hexproofFrom', colors: [], chosenColor: true },
        },
      ],
    };
  },
};

export const EVADE_CHOSEN_COLOR: Lowering<IrClause, Effects> = {
  head: 'evadeChosenColor',
  id: 'lower.evade-chosen-color',
  needs: ['effect:restrict', 'duration:untilEndOfTurn'],
  lower: (clause, ctx) =>
    eachObject(clause, ctx, (objects) => ({
      kind: 'restrict',
      objects,
      restriction: 'cantBeBlocked',
      blockers: { chosenColor: true },
      duration: 'untilEndOfTurn',
    })),
};
