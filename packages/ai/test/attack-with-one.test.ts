// "Each opponent must attack with at least one creature each combat if able." (Seeker of Slaanesh, CR 508.1d): the decision says `mustAttackWithOne`; a plan that attacks with nothing
// is given one attacker (`withinAttackBudget`), or the engine would refuse the declaration.
import type { AttackTarget, DeclareAttackersDecision, ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { withinAttackBudget } from '../src/legal';

const id = (n: number) => `o${n}` as ObjectId;
const player: AttackTarget = { kind: 'player', seat: 0 };

const decision = (extra: Record<string, unknown> = {}): DeclareAttackersDecision =>
  ({
    kind: 'declareAttackers',
    seat: 1,
    candidates: [1, 2].map((n) => ({ attacker: id(n), targets: [player] })),
    mustAttack: [],
    mustAttackWithOne: true,
    ...extra,
  }) as unknown as DeclareAttackersDecision;

describe('a requirement to attack with at least one creature', () => {
  test('an empty plan attacks with the first candidate', () => {
    expect(withinAttackBudget(decision(), [])).toEqual([{ attacker: id(1), target: player }]);
  });
  test('a plan that attacks keeps its attackers', () => {
    const plan = [{ attacker: id(2), target: player }];
    expect(withinAttackBudget(decision(), plan)).toEqual(plan);
  });
  test('without the requirement an empty plan stays empty', () => {
    expect(withinAttackBudget(decision({ mustAttackWithOne: undefined }), [])).toEqual([]);
  });
  test('a creature whose only target is taxed is not sent', () => {
    const d = decision({ attackCosts: [{ target: player, cost: ['1'], affordable: 1 }] });
    expect(withinAttackBudget(d, [])).toEqual([]);
  });
});
