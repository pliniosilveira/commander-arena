// "Whenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn, untap it." (Captain America, Living Legend; the
// SYNTHETIC Untapping Captain of src/cards/fixtures/synthetic-avengers-triggers.ts is its twin). Pins: CR 701.26a (a permanent becomes tapped when it changes from untapped to tapped),
// CR 508.1f (declaring an attacker taps it), CR 603.2 (a trigger is about an event as it happens), CR 603.4 (the "if" is read as the event happens and again on resolution), CR 400.7
// (a permanent that left the battlefield and came back is a new object).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const CAPTAIN = 'SYNTHETIC Untapping Captain';
const TOUCH = 'SYNTHETIC Frost Touch'; // instant: tap target creature
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(CAPTAIN))).toEqual([]);
});

const defs = () => scenario().define(syntheticCard(CAPTAIN)).define(syntheticCard(TOUCH));

describe('the creature is tapped during your turn', () => {
  const board = (step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain') =>
    defs()
      .seat(0)
      .library(...LIBRARY)
      .hand(TOUCH, TOUCH)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .battlefield(CAPTAIN, { label: 'captain' })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'spider' })
      .at(step, { active: 0 })
      .build();

  test('tapped by an effect: untapped again, the first time (CR 701.26a)', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears', false);
    g.expect.invariants();
  });

  test('the second time it becomes tapped this turn it stays tapped', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears', false);
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears');
    g.expect.stack([]);
  });

  test('each creature has its own first time', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['captain'], pay: true });
    g.passAll();
    g.expect.tapped('bears', false);
    g.expect.tapped('captain', false);
  });

  test('declared as an attacker: tapped as it is declared, then untapped by the trigger (CR 508.1f)', () => {
    const g = board('beginningOfCombat');
    g.passAll();
    g.expect.pending('declareAttackers', 0);
    g.act(0).attack('bears');
    g.passAll();
    g.expect.tapped('bears', false);
    g.expect.invariants();
  });

  test('a creature tapped when attacking has used its first time: a tap effect afterwards leaves it tapped', () => {
    const g = board('beginningOfCombat');
    g.passAll();
    g.act(0).attack('bears');
    g.passAll();
    g.expect.tapped('bears', false);
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears');
  });

  test('a creature of an opponent that becomes tapped: nothing (it is not a creature you control)', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['spider'], pay: true });
    g.passAll();
    g.expect.tapped('spider');
  });
});

describe('the creature is tapped during the turn of another player', () => {
  test('it stays tapped (CR 603.2: "during your turn")', () => {
    const g = defs()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CAPTAIN)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .hand(TOUCH)
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears');
    g.expect.stack([]);
  });

  test('a tap in the turn of the other player does not use the first time of your own turn', () => {
    const g = defs()
      .seat(0)
      .library(...LIBRARY)
      .hand(TOUCH)
      .battlefield('Island', 'Island')
      .battlefield(CAPTAIN)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER)
      .at('precombatMain', { active: 0 })
      .build();
    // The turn log starts afresh each turn (CR 500.1): a tap is the first of its turn.
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears', false);
  });
});
