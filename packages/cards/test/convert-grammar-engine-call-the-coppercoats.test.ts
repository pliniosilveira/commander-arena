// Call the Coppercoats (Rebellion Rising deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "Choose any number of target opponents." is a slot of any number of player targets (CR 115.1, 601.2c); "Strive — ... costs {1}{W} more to cast for each target beyond the first"
// (CR 601.2f) makes each opponent chosen cost more; X is the number of creatures those opponents control, counted as the spell resolves (CR 608.2c, 109.4).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const COPPER = 'Call the Coppercoats';
const BEARS = 'Grizzly Bears';
const copper = real(COPPER);

const humans = (g: {
  find: (q: { name: string; zone: 'battlefield'; seat: number }) => unknown[];
}) => g.find({ name: 'Human Soldier', zone: 'battlefield', seat: 0 });

function table(plains: number) {
  return scenario({ seats: 3 })
    .define(copper)
    .seat(0)
    .hand(COPPER)
    .battlefield(...Array.from({ length: plains }, () => 'Plains'))
    .library('Plains', 'Plains')
    .seat(1)
    .battlefield(BEARS, BEARS, BEARS)
    .library('Forest', 'Forest')
    .seat(2)
    .battlefield(BEARS, BEARS)
    .library('Forest', 'Forest')
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Call the Coppercoats', () => {
  test('the card is valid', () => {
    expect(validateCard(copper)).toEqual([]);
  });

  test('one opponent chosen: the printed cost of {2}{W}, and X is the creatures that opponent controls', () => {
    const g = table(6);
    g.act(0).cast(COPPER, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(humans(g)).toHaveLength(3);
    expect(
      g.find({ name: 'Plains', zone: 'battlefield', seat: 0 }).filter((o) => o.tapped),
    ).toHaveLength(3);
    g.expect.invariants();
  });

  test('two opponents chosen: each one beyond the first adds {1}{W}, and X counts the creatures of both', () => {
    const g = table(8);
    g.act(0).cast(COPPER, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.passAll();
    expect(humans(g)).toHaveLength(5);
    expect(
      g.find({ name: 'Plains', zone: 'battlefield', seat: 0 }).filter((o) => o.tapped),
    ).toHaveLength(5);
  });

  test('with no opponent chosen no token is made (X is 0)', () => {
    const g = table(6);
    g.act(0).cast(COPPER, { targets: [], pay: true });
    g.passAll();
    expect(humans(g)).toHaveLength(0);
  });

  test('the number of opponents is bounded by what the cost allows: {2}{W}, then {1}{W} for each one beyond the first', () => {
    // 4 Plains: one opponent costs 3, two would cost 5.
    const g = table(4);
    g.act(0).cast(COPPER, { pay: false });
    g.expect.pending('targets', 0);
    const pending = g.state.pending;
    expect(pending?.kind === 'targets' && pending.specs[0]?.max).toBe(1);
    expect(pending?.kind === 'targets' && pending.specs[0]?.min).toBe(0);
  });
});
