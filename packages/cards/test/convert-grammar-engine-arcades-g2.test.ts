// Issue 1126 (Arcades deck), group 2: The Pride of Hull Clade, read from its real Oracle text and run by the engine.
// "{2}{U}{U}: Until end of turn, target creature you control gets +1/+0, gains "Whenever this creature deals combat damage to a player, draw cards equal to its toughness," and can attack
// as though it didn't have defender."
// Pins: CR 611.2a (an effect of a resolving ability lasts for the turn), CR 613.1f (an ability is gained in layer 6), CR 613.4c (+1/+0 in layer 7c), CR 609.4 and 702.3b (it may attack
// although it has defender), CR 510.2 (combat damage is dealt to the player it attacks), CR 514.2 (the effects end in the cleanup step).
// The rulings of Scryfall are in the comments of the tests they decide.
import { applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PRIDE = real('The Pride of Hull Clade'); // 2/15, defender
const GUARDIAN = real('Axebane Guardian'); // 0/3, defender
const ABILITY = 2;

/** Whether the engine accepts seat `seat` declaring `attacker` attacking player `at`. */
function canAttack(g: ScenarioGame, seat: number, attacker: string, at: number): boolean {
  return applyAction(g.state, seat, {
    kind: 'declareAttackers',
    attacks: [{ attacker: g.id(attacker), target: { kind: 'player', seat: at } }],
  }).ok;
}

const board = (seats = 2) => {
  let b = scenario({ seats })
    .define(PRIDE)
    .define(GUARDIAN)
    .seat(0)
    .library('Island', { count: 20 })
    .battlefield(PRIDE.name, GUARDIAN.name, 'Island', 'Island', 'Island', 'Island');
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library('Island', { count: 6 });
  return b.at('precombatMain', { active: 0 }).build();
};

describe('The Pride of Hull Clade', () => {
  test('without the ability the creature with defender can not attack (CR 702.3b)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    expect(canAttack(g, 0, GUARDIAN.name, 1)).toBe(false);
  });

  test('{2}{U}{U}: the target gets +1/+0 and can attack as though it did not have defender (CR 613.4c, 609.4)', () => {
    const g = board();
    g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [GUARDIAN.name], pay: true });
    g.passAll();
    g.expect.pt(GUARDIAN.name, 1, 3);
    g.advanceTo('declareAttackers', { attack: false });
    expect(canAttack(g, 0, GUARDIAN.name, 1)).toBe(true);
  });

  test('when it deals combat damage to a player its controller draws cards equal to its toughness: the 1/3 deals 1 and draws 3', () => {
    const g = board();
    g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [GUARDIAN.name], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(GUARDIAN.name);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 39);
    g.expect.handSize(0, 3);
  });

  test('aimed at itself, the 3/15 attacks, deals 3 and draws 15', () => {
    const g = board();
    g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [PRIDE.name], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(PRIDE.name);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 37);
    g.expect.handSize(0, 15);
  });

  test('the effects last until end of turn: on the next turn the creature is 0/3 again (CR 514.2)', () => {
    const g = board();
    g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [GUARDIAN.name], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(GUARDIAN.name, 0, 3);
  });

  test('only a creature you control can be the target', () => {
    const g = scenario()
      .define(PRIDE)
      .define(GUARDIAN)
      .seat(0)
      .library('Island', { count: 6 })
      .battlefield(PRIDE.name, 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island', { count: 6 })
      .battlefield(GUARDIAN.name)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() =>
      g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [GUARDIAN.name], pay: true }),
    ).toThrow();
  });

  test('with three seats the creature damages only the opponent it attacks, and its controller draws', () => {
    const g = board(3);
    g.act(0).activate(PRIDE.name, { ability: ABILITY, targets: [GUARDIAN.name], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(GUARDIAN.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 39);
    g.expect.life(1, 40);
    g.expect.handSize(0, 3);
  });
});
