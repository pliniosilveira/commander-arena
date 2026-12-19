// Yuriko deck (issue 1120): Shadow of Mortality ({13}{B}{B}), "If your life total is less than your starting life total, this spell costs {X} less to cast, where X is the
// difference.", the real card read through the grammar with no override. Pins: CR 119.1 and 903.7 (the starting life total is the game's, 40 in Commander, read from the game's
// settings), 118.7a (only generic mana is reduced), 601.2f (the total cost is determined as the spell is cast). Three seats: an opponent's life total does not count.
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('Shadow of Mortality', () => {
  const SHADOW = real('Shadow of Mortality');

  const game = (life: number, swamps: number, opts: { startingLife?: number } = {}) => {
    const b = scenario({ seats: 3 });
    if (opts.startingLife !== undefined) b.settings({ startingLife: opts.startingLife });
    return b
      .define(SHADOW)
      .seat(0)
      .life(life)
      .hand(SHADOW.name)
      .battlefield('Swamp', { count: swamps })
      .library(...FILLER)
      .seat(1)
      .life(5)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  const castable = (g: ReturnType<typeof game>) =>
    getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell');

  test('is a cost reduction of the spell by how far your life is below the starting life total', () => {
    expect(SHADOW.faces[0]?.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells: { kind: 'this' },
          amount: { kind: 'lifeBelowStarting' },
        },
      },
    ]);
  });

  test('at 30 life of 40 it costs {3}{B}{B}: five Swamps cast it, four do not', () => {
    const g = game(30, 5);
    expect(castable(g)).toBe(true);
    g.act(0).cast(SHADOW.name, { pay: true });
    g.passAll();
    g.expect.zone(SHADOW.name, 'battlefield', { seat: 0 });
    expect(castable(game(30, 4))).toBe(false);
    g.expect.invariants();
  });

  test('at the starting life total, or above it, there is no reduction: an opponent at 5 life does not count', () => {
    expect(castable(game(40, 14))).toBe(false);
    expect(castable(game(40, 15))).toBe(true);
    expect(castable(game(55, 14))).toBe(false);
  });

  test('the generic mana is reduced at most to {0}: at 1 life it costs {B}{B}', () => {
    expect(castable(game(1, 2))).toBe(true);
    expect(castable(game(1, 1))).toBe(false);
  });

  test('the starting life total is the game’s: with 20 starting life, 10 life makes it cost {3}{B}{B}', () => {
    expect(castable(game(10, 5, { startingLife: 20 }))).toBe(true);
    expect(castable(game(10, 4, { startingLife: 20 }))).toBe(false);
  });
});
