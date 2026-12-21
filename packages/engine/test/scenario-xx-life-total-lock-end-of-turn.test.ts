// "Your life total can't change until end of turn" (Flare of Fortitude, top-1000 commander cards group G1): the engine's `preventPlayerLifeTotalChange` with the duration `untilEndOfTurn`.
// Pins: CR 611.2a (a continuous effect from a resolving spell lasts for the duration it states), CR 514.2 (Cleanup Step: "until end of turn" effects end), CR 119.7 and 119.8 (a player who
// can't gain or lose life: no life changes), CR 118.3 (a cost that can't be paid can't be paid: paying life needs a life total that can change).
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FREEZE = 'SYNTHETIC Freeze My Life';
const freeze: CardDefinition = singleFace({
  name: FREEZE,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Until end of turn, your life total can\u2019t change.',
  spell: {
    effect: {
      kind: 'preventPlayerLifeTotalChange',
      player: { kind: 'you' },
      duration: 'untilEndOfTurn',
    },
  },
});

const FREEZE_OPPONENTS = 'SYNTHETIC Freeze Their Life';
const freezeOpponents: CardDefinition = singleFace({
  name: FREEZE_OPPONENTS,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Until end of turn, each opponent\u2019s life total can\u2019t change.',
  spell: {
    effect: {
      kind: 'preventPlayerLifeTotalChange',
      player: { kind: 'eachOpponent' },
      duration: 'untilEndOfTurn',
    },
  },
});

const GAIN = 'SYNTHETIC Gain Five';
const gain: CardDefinition = singleFace({
  name: GAIN,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: You gain 5 life.',
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 5 } },
});

const start = (seats = 3) => {
  const b = scenario({ seats })
    .define(freeze)
    .define(freezeOpponents)
    .define(gain)
    .seat(0)
    .hand(FREEZE, FREEZE_OPPONENTS, GAIN, 'Lightning Bolt')
    .battlefield('Plains', 'Plains', 'Plains', 'Mountain')
    .library('Island', { count: 6 });
  for (let s = 1; s < seats; s += 1) {
    b.seat(s as 1 | 2 | 3)
      .hand('Lightning Bolt')
      .battlefield('Mountain', 'Mountain')
      .library('Island', { count: 6 });
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('a life total that can\u2019t change until end of turn', () => {
  test('the cards are valid', () => {
    expect(validateCard(freeze)).toEqual([]);
    expect(validateCard(freezeOpponents)).toEqual([]);
  });

  test('damage and life gain change nothing for the controller, and the other players are unaffected', () => {
    const g = start(3);
    g.act(0).cast(FREEZE, { pay: true });
    g.passAll();
    g.act(0).cast(GAIN, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 40);
    // Seat 2 is not locked: it still takes damage.
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.invariants();
  });

  test('it ends with the turn: the next turn damage hurts again', () => {
    const g = start(3);
    g.act(0).cast(FREEZE, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('an effect on each opponent locks every opponent of a table of four, not the controller', () => {
    const g = start(4);
    g.act(0).cast(FREEZE_OPPONENTS, { pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 3 }], pay: true });
    g.passAll();
    g.expect.life(3, 40);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });
});
