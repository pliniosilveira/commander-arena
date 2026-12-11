// The Eagles Are Coming! (deck support, Bard): "Choose target creature you own. If this spell was kicked, instead choose any number of target creatures you own. Return each chosen creature to
// your hand. At the beginning of the next upkeep, create a 4/4 white Bird Soldier creature token with flying for each creature returned to your hand this way." The SYNTHETIC card is imported
// through the grammar with the wording of the real card and played through applyAction. No real card's data is claimed beyond that wording.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const EAGLES = parsed(
  'SYNTHETIC Parsed Eagles',
  'Instant',
  'Kicker {2}{W}{W} (You may pay an additional {2}{W}{W} as you cast this spell.)\nChoose target creature you own. If this spell was kicked, instead choose any number of target creatures you own. Return each chosen creature to your hand. At the beginning of the next upkeep, create a 4/4 white Bird Soldier creature token with flying for each creature returned to your hand this way.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const MAKER = parsed(
  'SYNTHETIC Parsed Soldier Maker',
  'Creature — Human',
  '{T}: Create a 1/1 white Soldier creature token.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);

const birds = (g: ScenarioGame, seat: number): number =>
  g.state.battlefield.filter((id) => {
    const o = g.state.objects[id];
    return (
      o?.controller === seat && o.token !== null && o.token.characteristics.name === 'Bird Soldier'
    );
  }).length;

const upkeep = (g: ScenarioGame): void => {
  g.advanceTo('upkeep', { turn: 'next' });
  g.passAll();
};

describe('The Eagles Are Coming!', () => {
  const play = () =>
    scenario()
      .seat(0)
      .define(EAGLES)
      .define(MAKER)
      .hand(EAGLES.name)
      .battlefield(BEARS, SPIDER, MAKER.name)
      .battlefield('Plains', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .battlefield('Serra Angel')
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the card is valid', () => {
    expect(validateCard(EAGLES)).toEqual([]);
  });

  test('unkicked it returns one creature you own and one Bird arrives at the next upkeep', () => {
    const g = play();
    g.act(0).cast(EAGLES.name, { kicked: false, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    expect(birds(g, 0)).toBe(0);
    upkeep(g);
    expect(birds(g, 0)).toBe(1);
    g.expect.invariants();
  });

  test('the unkicked spell cannot target a creature you do not own', () => {
    const g = play();
    g.act(0).cast(EAGLES.name, { kicked: false });
    expect(() => g.act(0).chooseTargets('Serra Angel')).toThrow();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
  });

  test('kicked it returns any number of creatures and makes a Bird for each', () => {
    const g = play();
    g.act(0).cast(EAGLES.name, { kicked: true });
    g.act(0).chooseTargets(BEARS, SPIDER);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    upkeep(g);
    expect(birds(g, 0)).toBe(2);
    g.expect.invariants();
  });

  test('a token returned to the hand counts: a Bird for each creature, tokens included', () => {
    const g = play();
    g.act(0).activate(MAKER.name);
    g.passAll();
    g.act(0).cast(EAGLES.name, { kicked: true });
    g.act(0).chooseTargets(BEARS, { name: 'Soldier' });
    g.act(0).payAuto();
    g.passAll();
    g.expect.noObject('Soldier');
    upkeep(g);
    expect(birds(g, 0)).toBe(2);
    g.expect.invariants();
  });

  test('kicked with no target at all makes no Bird', () => {
    const g = play();
    g.act(0).cast(EAGLES.name, { kicked: true });
    g.act(0).chooseTargets();
    g.act(0).payAuto();
    g.passAll();
    upkeep(g);
    expect(birds(g, 0)).toBe(0);
  });

  test('the Birds are made at the next upkeep of any player, for the controller of the spell', () => {
    const g = play();
    g.act(0).cast(EAGLES.name, { kicked: false, targets: [BEARS], pay: true });
    g.passAll();
    // The spell was cast in seat 0's turn; the next upkeep is the opponent's.
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.passAll();
    expect(birds(g, 0)).toBe(1);
    expect(birds(g, 1)).toBe(0);
    g.expect.invariants();
  });
});

describe('The Eagles Are Coming! at a table of three', () => {
  test('the next upkeep is the next player in turn order, and the Bird is the controller of the spell', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(EAGLES)
      .hand(EAGLES.name)
      .battlefield(BEARS)
      .battlefield('Plains', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(EAGLES.name, { kicked: false, targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(birds(g, 0)).toBe(1);
    expect(birds(g, 1)).toBe(0);
    expect(birds(g, 2)).toBe(0);
    g.expect.invariants();
  });
});
