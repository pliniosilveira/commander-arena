// The intervening "if" of Breena, the Demagogue played through a real three-seat game (issue 753, step 5): "Whenever a player attacks one of your opponents, if that
// opponent has more life than another of your opponents, that attacking player draws a card." `scenario-xx-attacked-more-life.test.ts` reads the condition on
// built states; this file declares the attacks.
// Pins: CR 603.4 (an intervening "if" is read as the ability triggers and again as it resolves), CR 603.2c (one trigger for each player the declaration attacks),
// CR 508.6 (a player is attacked when a creature attacks them), and "another of your opponents": the controller is not one of its own opponents.
// Cards: the SYNTHETIC "Demagogue Watcher" of this file and the real Grizzly Bears, Raging Goblin and basic lands.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WATCHER = 'SYNTHETIC Demagogue Watcher';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const watcher = singleFaceCard({
  name: WATCHER,
  manaCost: ['2', 'W', 'B'],
  types: ['creature'],
  subtypes: ['Bird', 'Bard'],
  colors: ['W', 'B'],
  colorIdentity: ['W', 'B'],
  power: 1,
  toughness: 3,
  oracleText:
    'Whenever a player attacks one of your opponents, if that opponent has more life than another of your opponents, that attacking player draws a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'playerAttacksOpponent' },
      interveningIf: { kind: 'attackedHasMoreLifeThanOtherOpponent' },
      effect: { kind: 'draw', player: { kind: 'triggerPlayer' }, count: 1 },
    },
  ],
});

/** Three seats: seat 0 has the Watcher; seat 1 is active with the attackers; the lives are given per seat. */
function game(lives: readonly [number, number, number], bolt = false) {
  const b = scenario({ seats: 3 })
    .define(watcher)
    .seat(0)
    .life(lives[0])
    .battlefield(WATCHER)
    .library(...LIBRARY)
    .seat(1)
    .life(lives[1])
    .battlefield(BEARS, GOBLIN)
    .library(...LIBRARY);
  if (bolt) b.hand('Lightning Bolt').battlefield('Mountain');
  return b
    .seat(2)
    .life(lives[2])
    .library(...LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();
}

describe('"if that opponent has more life than another of your opponents" in a three-seat game', () => {
  test('seat 1 attacks seat 2, who has more life than seat 1: seat 1 draws', () => {
    const g = game([40, 20, 30]);
    const before = g.state.seats[1]?.hand.length ?? 0;
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    g.expect.stack([`${WATCHER} (ability)`]);
    g.passAll();
    expect(g.state.seats[1]?.hand.length).toBe(before + 1);
    g.expect.invariants();
  });

  test('seat 2 has less life than seat 1: the ability does not trigger', () => {
    const g = game([40, 30, 20]);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('equal life is not more: no trigger', () => {
    const g = game([40, 25, 25]);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    expect(g.state.stack).toHaveLength(0);
  });

  test("an attack on the Watcher's controller is no attack on one of its opponents: no trigger, whatever the lives", () => {
    const g = game([99, 20, 30]);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('the attacked opponent loses life before the ability resolves: checked again, it does nothing (CR 603.4)', () => {
    const g = game([40, 20, 22], true);
    const before = g.state.seats[1]?.hand.length ?? 0;
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    g.expect.stack([`${WATCHER} (ability)`]);
    // In response the attacker bolts seat 2 down to 19, below seat 1's 20.
    g.act(1)
      .cast('Lightning Bolt')
      .targets([{ player: 2 }])
      .pay();
    g.passAll();
    g.expect.life(2, 19);
    g.passAll();
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.seats[1]?.hand.length).toBe(before - 1);
  });
});
