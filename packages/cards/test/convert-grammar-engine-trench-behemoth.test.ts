// Reap the Tides deck (issue 194), Trench Behemoth, read from its real Oracle text and run by the engine.
// "Return a land you control to its owner's hand: Untap this creature. It gains hexproof until end of turn." (a cost with no symbol before it)
// "Landfall: target creature an opponent controls attacks during its controller's next combat phase if able."
// Rulings (unverified here): the ability may be activated when the creature is untapped or hexproof already; a creature that can't attack
// (tapped) does not; its controller still chooses whom it attacks.
// Pins: CR 118.3 (a cost is paid by the player: they choose the land), CR 508.1d (a requirement to attack), CR 611.2a and 611.2c.
// CR text unchecked in this session.
import { applyAction, type ObjectId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BEHEMOTH = real('Trench Behemoth');
const SPIDER = 'Giant Spider';
const ISLAND = 'Island';

test('the card is valid', () => {
  expect(validateCard(BEHEMOTH)).toEqual([]);
});

const attackOk = (g: ScenarioGame, seat: number, attackers: readonly ObjectId[], at: number) =>
  applyAction(g.state, seat, {
    kind: 'declareAttackers',
    attacks: attackers.map((attacker) => ({ attacker, target: { kind: 'player', seat: at } })),
  }).ok;

const required = (g: ScenarioGame) =>
  g.state.continuousEffects.filter(
    (e) => e.change.kind === 'restrict' && e.change.restriction === 'attacksEachCombat',
  );

describe('the cost: return a land you control to its owner hand', () => {
  const board = () =>
    scenario({ seats: 2 })
      .define(BEHEMOTH)
      .seat(0)
      .library(ISLAND, { count: 12 })
      .battlefield(BEHEMOTH.name, ISLAND, 'Forest')
      .seat(1)
      .library(ISLAND, { count: 12 })
      .battlefield(ISLAND)
      .at('precombatMain')
      .build();

  test('the player chooses the land; it goes to its owner hand; the creature untaps and gains hexproof until end of turn (CR 118.3)', () => {
    const g = board();
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.act(0).activate(BEHEMOTH.name);
    g.act(0).choosePermanents('Forest');
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.passAll();
    expect(g.state.objects[g.id(BEHEMOTH.name)]?.tapped).toBe(false);
    g.expect.derived(BEHEMOTH.name, { keywords: ['hexproof'] });
    g.expect.invariants();
  });

  test('it can be activated when the creature is untapped already, and again for the next land', () => {
    const g = board();
    g.act(0).activate(BEHEMOTH.name);
    g.act(0).choosePermanents(ISLAND);
    g.passAll();
    // One land is left: it is the only choice, so the engine makes it.
    g.act(0).activate(BEHEMOTH.name);
    g.passAll();
    g.expect.zone(ISLAND, 'hand', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with no land to return the ability cannot be activated', () => {
    const g = scenario({ seats: 2 })
      .define(BEHEMOTH)
      .seat(0)
      .library(ISLAND, { count: 12 })
      .battlefield(BEHEMOTH.name)
      .seat(1)
      .library(ISLAND, { count: 12 })
      .at('precombatMain')
      .build();
    expect(g.act(0).try.activate(BEHEMOTH.name).ok).toBe(false);
  });
});

describe('landfall: the target must attack in its controller next combat phase if able (CR 508.1d)', () => {
  const board = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(BEHEMOTH)
      .seat(0)
      .library(ISLAND, { count: 12 })
      .hand(ISLAND)
      .battlefield(BEHEMOTH.name)
      .seat(1)
      .library(ISLAND, { count: 12 })
      .battlefield(SPIDER);
    if (seats === 3) b.seat(2).library(ISLAND, { count: 12 }).battlefield(SPIDER);
    return b.at('precombatMain').build();
  };
  const spider = (g: ScenarioGame, seat: number) => g.id({ name: SPIDER, seat });

  const land = (g: ScenarioGame, seat: number) => {
    g.act(0).playLand(ISLAND);
    // With one opponent the only target is chosen by the engine.
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ name: SPIDER, seat });
    g.passAll();
  };

  test('it names the creature, and on its controller turn it must attack or the declaration is refused', () => {
    const g = board(2);
    land(g, 1);
    expect(required(g)).toHaveLength(1);
    expect(required(g)[0]?.objects).toEqual([spider(g, 1)]);
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(attackOk(g, 1, [], 0)).toBe(false);
    expect(attackOk(g, 1, [spider(g, 1)], 0)).toBe(true);
  });

  test('in a game of three the creature of either opponent can be named, and only that one is required', () => {
    const g = board(3);
    land(g, 2);
    expect(required(g)[0]?.objects).toEqual([spider(g, 2)]);
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(attackOk(g, 1, [], 0)).toBe(true);
  });

  test('its controller chooses whom it attacks, and the requirement ends with that combat', () => {
    const g = board(3);
    land(g, 1);
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(attackOk(g, 1, [spider(g, 1)], 2)).toBe(true);
    g.act(1).attack(spider(g, 1), { player: 2 });
    g.advanceTo('postcombatMain');
    expect(required(g)).toHaveLength(0);
  });

  test('a creature that cannot attack (a Wall) is not forced to: the declaration with no attackers is legal', () => {
    const g = scenario({ seats: 2 })
      .define(BEHEMOTH)
      .seat(0)
      .library(ISLAND, { count: 12 })
      .hand(ISLAND)
      .battlefield(BEHEMOTH.name)
      .seat(1)
      .library(ISLAND, { count: 12 })
      .battlefield('Wall of Stone')
      .at('precombatMain')
      .build();
    g.act(0).playLand(ISLAND);
    g.passAll();
    expect(required(g)).toHaveLength(1);
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(1);
    // Nothing can attack, so there is no declaration to make and nothing is demanded of the player.
    expect(g.state.pending?.kind).not.toBe('declareAttackers');
    g.advanceTo('postcombatMain');
    expect(required(g)).toHaveLength(0);
  });
});
