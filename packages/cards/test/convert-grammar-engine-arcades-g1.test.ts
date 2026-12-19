// Issue 1126 (Arcades deck), group 1: Arcades, the Strategist and Ghalta the Immovable, read from their real Oracle text and run by the engine.
// "Each creature you control with defender assigns combat damage equal to its toughness rather than its power and can attack as though it didn't have defender."
// "Each creature you control with toughness greater than its power assigns combat damage equal to its toughness rather than its power."
// Pins: CR 702.3b (a creature with defender can't attack), CR 609.4 (an "as though" effect changes only what it names), CR 510.1a (combat damage is the power, or what an effect
// says), CR 208.1 (power and toughness as the creature has them now), CR 613.8a (a group named by power and toughness is read after the effects that change them).
// The rulings of Scryfall are in the comments of the tests they decide.
import { applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ARCADES = real('Arcades, the Strategist'); // 3/5 flying, vigilance
const GHALTA = real('Ghalta the Immovable'); // 0/7
const GUARDIAN = real('Axebane Guardian'); // 0/3, defender
const BEARS = 'Grizzly Bears'; // 2/2

/** Whether the engine accepts seat `seat` declaring `attacker` attacking player `at`. */
function canAttack(g: ScenarioGame, seat: number, attacker: string, at: number): boolean {
  return applyAction(g.state, seat, {
    kind: 'declareAttackers',
    attacks: [{ attacker: g.id(attacker), target: { kind: 'player', seat: at } }],
  }).ok;
}

describe('Arcades, the Strategist', () => {
  const board = (lord: boolean) => {
    const own = lord ? [ARCADES.name, GUARDIAN.name, BEARS] : [GUARDIAN.name, BEARS];
    return scenario()
      .define(ARCADES)
      .define(GUARDIAN)
      .seat(0)
      .library('Forest', { count: 6 })
      .battlefield(...own)
      .seat(1)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('a creature with defender can not attack without it (CR 702.3b) and can with it (CR 609.4)', () => {
    const g = board(false);
    g.advanceTo('declareAttackers', { attack: false });
    expect(canAttack(g, 0, GUARDIAN.name, 1)).toBe(false);
    const h = board(true);
    h.advanceTo('declareAttackers', { attack: false });
    expect(canAttack(h, 0, GUARDIAN.name, 1)).toBe(true);
  });

  test('the 0/3 with defender assigns combat damage equal to its toughness: 3 (CR 510.1a)', () => {
    const g = board(true);
    g.advanceTo('declareAttackers');
    g.act(0).attack(GUARDIAN.name);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 37);
  });

  test('creatures without defender still assign their power: the 2/2 deals 2 and Arcades itself 3', () => {
    const g = board(true);
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS, ARCADES.name]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 35);
  });

  test('power and toughness themselves do not change (ruling 2021-03-19)', () => {
    const g = board(true);
    g.expect.pt(GUARDIAN.name, 0, 3);
  });

  test('whenever a creature you control with defender enters, draw a card; one without defender draws nothing', () => {
    const g = scenario()
      .define(ARCADES)
      .define(GUARDIAN)
      .seat(0)
      .hand(GUARDIAN.name)
      .library('Forest', { count: 6 })
      .battlefield(ARCADES.name, 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GUARDIAN.name, { pay: true });
    g.passAll();
    g.expect.zone(GUARDIAN.name, 'battlefield');
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('with three seats the creature with defender attacks the chosen opponent and damages only them', () => {
    const g = scenario({ seats: 3 })
      .define(ARCADES)
      .define(GUARDIAN)
      .seat(0)
      .library('Forest', { count: 6 })
      .battlefield(ARCADES.name, GUARDIAN.name)
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(GUARDIAN.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 37);
    g.expect.life(1, 40);
  });
});

describe('Ghalta the Immovable', () => {
  const board = (seats = 2) => {
    let b = scenario({ seats })
      .define(GHALTA)
      .define(GUARDIAN)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield(GHALTA.name, GUARDIAN.name, BEARS);
    for (let s = 1; s < seats; s += 1) b = b.seat(s).library('Plains', { count: 6 });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('creatures you control can attack as though they did not have defender (CR 609.4)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    expect(canAttack(g, 0, GUARDIAN.name, 1)).toBe(true);
  });

  test('a creature whose toughness is greater than its power assigns its toughness: the 0/3 deals 3 and Ghalta 7 (CR 510.1a)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack([GUARDIAN.name, GHALTA.name]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 30);
  });

  test('a creature whose toughness equals its power assigns its power: the 2/2 deals 2', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 38);
  });

  test('the group is read from power and toughness as they are now: a 2/2 with a +1/+1 counter is 3/3 and deals 3, a 0/3 with one is 1/4 and deals 4 (CR 208.1, 613.8a)', () => {
    const g = scenario()
      .define(GHALTA)
      .define(GUARDIAN)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield(GHALTA.name)
      .battlefield(GUARDIAN.name, { counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { counters: { '+1/+1': 1 } })
      .seat(1)
      .library('Plains', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(GUARDIAN.name, 1, 4);
    g.advanceTo('declareAttackers');
    g.act(0).attack([GUARDIAN.name, BEARS]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 33);
  });

  test('with three seats each attacker damages only the opponent it attacks', () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(GUARDIAN.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 37);
    g.expect.life(1, 40);
  });
});
