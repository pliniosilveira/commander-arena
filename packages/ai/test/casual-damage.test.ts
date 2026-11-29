// How the agents divide combat damage (CR 510.1) when an effect lets a blocked creature assign as though it weren't blocked (CR 510.1b, 510.1c; Ruxa, Patient Professor).
import type { DamageChoice, ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { divideDamage } from '../src/casual-damage';

const id = (n: number) => `o${n}` as ObjectId;
const PLAYER = { kind: 'player', seat: 1 } as const;

const choice = (power: number, lethal: readonly number[], asUnblocked = true): DamageChoice => ({
  source: id(1),
  power,
  deathtouch: false,
  trample: false,
  blockers: lethal.map((l, i) => ({ object: id(10 + i), lethal: l })),
  tramplesOver: null,
  ...(asUnblocked ? { asUnblocked: PLAYER } : {}),
});

describe('divideDamage', () => {
  test('a creature that cannot kill its blocker goes for what it attacks, all of it', () => {
    expect(divideDamage([choice(2, [3])])).toEqual([{ source: id(1), to: PLAYER, amount: 2 }]);
  });

  test('a creature that kills every blocker keeps the usual division', () => {
    expect(divideDamage([choice(4, [2, 2])])).toEqual([
      { source: id(1), to: { kind: 'object', id: id(10) }, amount: 2 },
      { source: id(1), to: { kind: 'object', id: id(11) }, amount: 2 },
    ]);
  });

  test('a creature whose blockers all left goes for what it attacks', () => {
    expect(divideDamage([choice(3, [])])).toEqual([{ source: id(1), to: PLAYER, amount: 3 }]);
  });

  test('a creature without the choice is divided as always', () => {
    expect(divideDamage([choice(2, [3], false)])).toEqual([
      { source: id(1), to: { kind: 'object', id: id(10) }, amount: 2 },
    ]);
  });
});
