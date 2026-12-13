// "~ deals X plus 2 damage to each creature that didn't enter this turn." (Let the Galaxy Burn, The Ruinous Powers deck): read by `amount.x-plus` and `noun.each-permanent`
// and run through applyAction with three seats. Pins: CR 107.3a (the X announced), CR 120.3 (damage), CR 400.7 (a permanent that entered this turn is a new object, so the
// spell skips it) and CR 608.2c (which creatures are hit is worked out as the spell resolves). The spell is SYNTHETIC (named so) with the real Oracle sentence.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT = "~ deals X plus 2 damage to each creature that didn't enter this turn.";
const SPELL = parsed('SYNTHETIC Burn Old Creatures', 'Sorcery', TEXT, { manaCost: '{X}{R}{R}' });
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4

describe('the lowering of "X plus 2 damage to each creature that didn\'t enter this turn"', () => {
  test('is a dealDamage of the sum of X and 2 to the creatures that did not enter this turn', () => {
    expect(SPELL.faces[0]?.spell?.effect).toEqual({
      kind: 'dealDamage',
      amount: { kind: 'sum', of: [{ kind: 'x' }, 2] },
      to: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], notEnteredThisTurn: true },
      },
    });
  });
});

describe('Let the Galaxy Burn style spell (CR 107.3a, 400.7, 608.2c)', () => {
  test('X = 1 deals 3 to every creature of every seat that was there at the start of the turn, but not to one that entered this turn', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(BEARS, SPELL.name)
      .pool('GGRRRRRR')
      .battlefield(BEARS, { label: 'old bears' })
      .seat(1)
      .battlefield(BEARS)
      .battlefield(ANGEL)
      .seat(2)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.act(0).cast(SPELL.name, { x: 1, pay: true });
    g.passAll();
    // The two Bears that were there before die; the Bears cast this turn took no damage.
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.damage(ANGEL, 3);
    g.expect.invariants();
  });

  test('X = 0 still deals 2', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('RR')
      .seat(1)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { x: 0, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });
});
