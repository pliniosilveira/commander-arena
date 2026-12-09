// O-Kagachi, Vengeful Kami through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs.
// The name and the lines are the real ones. The board is the engine's own fixtures (Grizzly Bears, Healer's Hawk, a SYNTHETIC vanilla planeswalker).
// Pins: CR 508.6 (a player "attacked [a player]" when a creature was declared attacking that player; an attack at a planeswalker is not one), CR 603.4 (the intervening "if" is read as
// the ability triggers and as it resolves), CR 510.2 (combat damage is dealt at once), CR 115.1 and 109.4 (the target is a nonland permanent of the player who was dealt the damage).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const KAGACHI = parsed(
  'O-Kagachi, Vengeful Kami',
  'Legendary Creature — Dragon Spirit',
  'Flying, trample\nWhenever ~ deals combat damage to a player, if that player attacked you during their last turn, exile target nonland permanent that player controls.',
  {
    manaCost: '{1}{W}{U}{B}{R}{G}',
    colors: ['W', 'U', 'B', 'R', 'G'],
    power: '6',
    toughness: '6',
  },
);

/**
 * Seat 1 (the active player) attacks `at` with the Bears in the turn before seat 0's: `at` is a seat, or the planeswalker of seat 0, or nothing. Then the game walks to seat 0's
 * declare attackers decision (a three-seat table, so seat 2 takes a turn in between). Seat 1 has the Hawk and a Forest, seat 2 a Forest and the Bears' twin.
 */
function table(at: 'seat0' | 'seat2' | 'walker' | 'nobody') {
  const g = scenario({ seats: 3 })
    .define(KAGACHI)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(KAGACHI.name, WALKER)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, HAWK, 'Forest')
    .seat(2)
    .library(...LIBRARY)
    .battlefield('Forest', 'Mountain')
    .at('precombatMain', { active: 1 })
    .build();
  if (at === 'nobody') {
    g.advanceTo('end');
  } else {
    g.advanceTo('declareAttackers', { attack: false });
    const target = at === 'seat0' ? { player: 0 } : at === 'seat2' ? { player: 2 } : WALKER;
    g.act(1).declareAttackers([{ attacker: BEARS, target }]);
    g.advanceTo('end');
  }
  // Seat 2's turn goes by (nobody attacks), then seat 0's turn comes to its declare attackers decision.
  g.advanceTo('precombatMain', { turn: 'next' });
  g.advanceTo('declareAttackers', { turn: 'next', attack: false });
  return g;
}

describe('O-Kagachi, Vengeful Kami (CR 508.6, 603.4)', () => {
  test('the card is read whole', () => {
    expect(KAGACHI.faces[0]?.abilities.length).toBeGreaterThanOrEqual(3);
  });

  test('the damaged player attacked you in their last turn: a nonland permanent of theirs is exiled', () => {
    const g = table('seat0');
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.expect.stack([`${KAGACHI.name} (ability)`]);
    g.act(0).chooseTargets(HAWK);
    g.passAll();
    g.expect.zone(HAWK, 'exile');
    g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 1 });
    g.expect.life(1, 34);
    g.expect.invariants();
  });

  test('the target must be a nonland permanent of the damaged player: their land and the permanents of the other players are not offered', () => {
    const g = table('seat0');
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    const pending = g.state.pending;
    if (pending?.kind !== 'targets')
      throw new Error(`expected a targets decision, got ${pending?.kind}`);
    const offered = JSON.stringify(pending.specs.map((spec) => spec.legal));
    for (const name of [BEARS, HAWK]) expect(offered).toContain(`${g.id(name)}`);
    for (const name of [WALKER, KAGACHI.name]) expect(offered).not.toContain(`${g.id(name)}`);
    // Seat 1's Forest and seat 2's lands are not legal either.
    for (const land of g.find({ name: 'Forest' }).concat(g.find({ name: 'Mountain' }))) {
      expect(offered).not.toContain(`${land.id}`);
    }
  });

  test('the damaged player attacked another player: no trigger', () => {
    const g = table('seat2');
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.expect.stack([]);
    g.expect.zone(HAWK, 'battlefield', { seat: 1, count: 1 });
    g.expect.life(1, 34);
  });

  test('the damaged player attacked a planeswalker of yours: that is not an attack on you, no trigger', () => {
    const g = table('walker');
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.expect.stack([]);
    g.expect.zone(HAWK, 'battlefield', { seat: 1, count: 1 });
  });

  test('the damaged player did not attack at all: no trigger', () => {
    const g = table('nobody');
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.expect.stack([]);
    g.expect.zone(HAWK, 'battlefield', { seat: 1, count: 1 });
  });

  test('another player in the same game decides separately: seat 2 did not attack you, so no trigger on seat 2', () => {
    const g = table('seat0');
    g.act(0).declareAttackers([{ attacker: KAGACHI.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.expect.stack([]);
    g.expect.zone('Mountain', 'battlefield', { seat: 2, count: 1 });
  });
});
