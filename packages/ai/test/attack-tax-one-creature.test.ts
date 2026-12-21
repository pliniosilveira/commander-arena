// "Enchanted creature can't attack or block unless its controller pays {3}." (Oppressive Rays; CR 508.1d, 508.1h): the decision's `attackCosts` names the one creature that pays
// (`attackers`); the others attack every target for free, and the agents' declarations neither trim them nor count them against `affordable`. Three seats: two opponents.
// The decision is built by hand, in the shape the engine sends.
import type {
  AttackTarget,
  DeclareAttackersDecision,
  ObjectId,
  ObjectView,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { payForAttacks } from '../src/casual-play-rules';
import { withinAttackBudget } from '../src/legal';

const id = (n: number) => `o${n}` as ObjectId;
const one: AttackTarget = { kind: 'player', seat: 1 };
const two: AttackTarget = { kind: 'player', seat: 2 };

const decision = (affordable: number): DeclareAttackersDecision =>
  ({
    kind: 'declareAttackers',
    seat: 0,
    candidates: [1, 2, 3].map((n) => ({ attacker: id(n), targets: [one, two] })),
    mustAttack: [],
    attackCosts: [one, two].map((target) => ({
      target,
      cost: ['3'],
      affordable,
      attackers: [id(1)],
    })),
  }) as unknown as DeclareAttackersDecision;

describe('a tax on one creature, at every target', () => {
  test('with no mana the taxed creature stays home and the others attack both opponents', () => {
    const out = withinAttackBudget(decision(0), [
      { attacker: id(1), target: one },
      { attacker: id(2), target: one },
      { attacker: id(3), target: two },
    ]);
    expect(out).toEqual([
      { attacker: id(2), target: one },
      { attacker: id(3), target: two },
    ]);
  });

  test('with the mana for it the taxed creature attacks too', () => {
    const attacks = [
      { attacker: id(1), target: two },
      { attacker: id(2), target: one },
      { attacker: id(3), target: one },
    ];
    expect(withinAttackBudget(decision(1), attacks)).toEqual(attacks);
  });

  test('the casual agent sends the free creatures and pays for the taxed one only when it is worth it', () => {
    const planned = [1, 2, 3].map((n) => ({
      attacker: id(n),
      object: { id: id(n), power: n === 1 ? 2 : 3 } as unknown as ObjectView,
      target: one,
      targets: [one, two],
    }));
    expect(payForAttacks(decision(1), planned, false).map((p) => p.attacker)).toEqual([
      id(2),
      id(3),
    ]);
    expect(payForAttacks(decision(1), planned, true).map((p) => p.attacker)).toEqual([
      id(1),
      id(2),
      id(3),
    ]);
  });
});
