// "~ can't attack alone" / "~ can't block alone" (Mogg Flunkies, CR 506.5, 508.1a, 509.1a): the decision names the creatures that have it; a plan whose only attacker (blocker) is one of them is
// given a partner (`withinAttackBudget`, `withinBlockBudget`), or dropped when there is none, or the engine would refuse the declaration.
import type {
  AttackTarget,
  DeclareAttackersDecision,
  DeclareBlockersDecision,
  ObjectId,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { withinAttackBudget, withinBlockBudget } from '../src/legal';

const id = (n: number) => `o${n}` as ObjectId;
const player: AttackTarget = { kind: 'player', seat: 0 };

const attackDecision = (extra: Record<string, unknown> = {}): DeclareAttackersDecision =>
  ({
    kind: 'declareAttackers',
    seat: 1,
    candidates: [1, 2].map((n) => ({ attacker: id(n), targets: [player] })),
    mustAttack: [],
    cantAttackAlone: [id(1)],
    ...extra,
  }) as unknown as DeclareAttackersDecision;

describe("a creature that can't attack alone", () => {
  test('a plan with it alone is given the other candidate', () => {
    expect(withinAttackBudget(attackDecision(), [{ attacker: id(1), target: player }])).toEqual([
      { attacker: id(1), target: player },
      { attacker: id(2), target: player },
    ]);
  });
  test('a plan with another creature alone, or with both, is kept', () => {
    const other = [{ attacker: id(2), target: player }];
    expect(withinAttackBudget(attackDecision(), other)).toEqual(other);
    const both = [
      { attacker: id(1), target: player },
      { attacker: id(2), target: player },
    ];
    expect(withinAttackBudget(attackDecision(), both)).toEqual(both);
  });
  test('with no other candidate the plan is dropped', () => {
    const d = attackDecision({ candidates: [{ attacker: id(1), targets: [player] }] });
    expect(withinAttackBudget(d, [{ attacker: id(1), target: player }])).toEqual([]);
  });
  test('with a limit of one attacker the plan is dropped', () => {
    expect(
      withinAttackBudget(attackDecision({ maxAttackers: 1 }), [
        { attacker: id(1), target: player },
      ]),
    ).toEqual([]);
  });
  test('a partner whose only target is taxed is not sent', () => {
    const d = attackDecision({ attackCosts: [{ target: player, cost: ['1'], affordable: 1 }] });
    expect(withinAttackBudget(d, [{ attacker: id(1), target: player }])).toEqual([]);
  });
  test('without the restriction a lone plan is untouched', () => {
    const plan = [{ attacker: id(1), target: player }];
    expect(withinAttackBudget(attackDecision({ cantAttackAlone: undefined }), plan)).toEqual(plan);
  });
});

const blockDecision = (extra: Record<string, unknown> = {}): DeclareBlockersDecision =>
  ({
    kind: 'declareBlockers',
    seat: 1,
    attackers: [{ attacker: id(9), target: player, minBlockers: 1 }],
    candidates: [1, 2].map((n) => ({ blocker: id(n), canBlock: [id(9)] })),
    cantBlockAlone: [id(1)],
    ...extra,
  }) as unknown as DeclareBlockersDecision;

describe("a creature that can't block alone", () => {
  test('a plan with it alone is given another blocker', () => {
    expect(withinBlockBudget(blockDecision(), [{ blocker: id(1), attacker: id(9) }])).toEqual([
      { blocker: id(1), attacker: id(9) },
      { blocker: id(2), attacker: id(9) },
    ]);
  });
  test('a plan with another creature alone is kept', () => {
    const plan = [{ blocker: id(2), attacker: id(9) }];
    expect(withinBlockBudget(blockDecision(), plan)).toEqual(plan);
  });
  test('with no other candidate, or a limit of one blocker, the plan is dropped', () => {
    const one = blockDecision({ candidates: [{ blocker: id(1), canBlock: [id(9)] }] });
    expect(withinBlockBudget(one, [{ blocker: id(1), attacker: id(9) }])).toEqual([]);
    expect(
      withinBlockBudget(blockDecision({ maxBlockers: 1 }), [{ blocker: id(1), attacker: id(9) }]),
    ).toEqual([]);
  });
  test('a partner that can only block an attacker needing two blockers is not used', () => {
    const d = blockDecision({
      attackers: [
        { attacker: id(9), target: player, minBlockers: 1 },
        { attacker: id(8), target: player, minBlockers: 2 },
      ],
      candidates: [
        { blocker: id(1), canBlock: [id(9)] },
        { blocker: id(2), canBlock: [id(8)] },
      ],
    });
    expect(withinBlockBudget(d, [{ blocker: id(1), attacker: id(9) }])).toEqual([]);
  });
});
