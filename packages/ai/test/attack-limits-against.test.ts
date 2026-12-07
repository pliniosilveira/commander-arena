// "No more than one creature can attack ~ each combat" (The Eternal Wanderer, CR 508.1c): the decision lists `attackLimits`; the agents' declarations keep to it (`withinAttackBudget`).
import type { AttackTarget, DeclareAttackersDecision, ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { withinAttackBudget } from '../src/legal';

const id = (n: number) => `o${n}` as ObjectId;
const walker: AttackTarget = { kind: 'permanent', object: id(9) };
const player: AttackTarget = { kind: 'player', seat: 1 };

const decision = (targetsOf: (n: number) => AttackTarget[]): DeclareAttackersDecision =>
  ({
    kind: 'declareAttackers',
    seat: 0,
    candidates: [1, 2, 3].map((n) => ({ attacker: id(n), targets: targetsOf(n) })),
    mustAttack: [],
    attackLimits: [{ target: walker, max: 1 }],
  }) as unknown as DeclareAttackersDecision;

describe('an attack limit against one permanent', () => {
  test('a second attacker of the planeswalker goes to the player instead', () => {
    const d = decision(() => [walker, player]);
    const out = withinAttackBudget(
      d,
      [1, 2, 3].map((n) => ({ attacker: id(n), target: walker })),
    );
    expect(out.filter((a) => a.target === walker)).toHaveLength(1);
    expect(out).toHaveLength(3);
  });

  test('an attacker that can attack nothing else stays home', () => {
    const d = decision(() => [walker]);
    const out = withinAttackBudget(
      d,
      [1, 2, 3].map((n) => ({ attacker: id(n), target: walker })),
    );
    expect(out).toEqual([{ attacker: id(1), target: walker }]);
  });

  // Found by the precon soak: the attackers a tax on the player left unpaid were all sent to the
  // untaxed planeswalker, past its limit, and the engine refused the declaration.
  test('attackers that cannot pay the tax on the player do not pile onto the limited permanent', () => {
    const d = {
      ...decision(() => [walker, player]),
      attackCosts: [{ target: player, affordable: 0 }],
    } as unknown as DeclareAttackersDecision;
    const out = withinAttackBudget(
      d,
      [1, 2, 3].map((n) => ({ attacker: id(n), target: player })),
    );
    expect(out).toEqual([{ attacker: id(1), target: walker }]);
  });
});
