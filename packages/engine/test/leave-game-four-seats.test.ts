// A player leaves a game of four seats (issue 753, step 5). Combat damage aimed at a player who has left the game (CR 800.4e): "If combat damage would be assigned to a player who has left the game, that damage
// isn't assigned." A creature attacking that player stays in combat (it is not removed, CR 506.4 does not list it) but assigns nothing, so nothing that
// reads combat damage dealt happens: no life gained by lifelink (CR 702.15b), no "deals combat damage to a player" trigger (CR 603.2). The creatures of
// the same attack aimed at a player still in the game deal their damage as usual. And the turn of a player who has left doesn't begin (CR 800.4k): the
// next player in turn order who is still in the game takes it. The cards are real fixtures, or SYNTHETIC ones defined here.
import { describe, expect, test } from 'vitest';
import { kw, singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 20 }, () => 'Island');

/** SYNTHETIC: lifelink, and "Whenever this creature deals combat damage to a player, draw a card." */
const LEECH = singleFace({
  name: 'SYNTHETIC Departed Leech',
  manaCost: ['1', 'B'],
  types: ['creature'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 3,
  toughness: 3,
  oracleText: 'Lifelink\nWhenever this creature deals combat damage to a player, draw a card.',
  abilities: [
    kw('lifelink'),
    {
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

/** Four seats, seat 0 active with the Leech and Bears; the others have nothing that can block. */
function game() {
  return scenario({ seats: 4 })
    .define(LEECH)
    .seat(0)
    .battlefield(LEECH.name, BEARS)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .seat(3)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('combat damage to a player who has left the game (CR 800.4e)', () => {
  test('the attacker aimed at the player who left assigns nothing: no lifelink, no trigger; the other attacker deals its damage', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: LEECH.name, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    // Seat 1 leaves after blockers are declared, while the Leech is still attacking it.
    expect(g.state.pending?.kind).toBe('priority');
    g.act(0).pass();
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).concede();
    g.expect.hasLost(1);
    expect(g.state.combat?.attackers.map((a) => a.object)).toHaveLength(2);
    const lifeBefore = g.state.seats[0]?.life ?? 0;
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('endOfCombat');
    expect(g.state.seats[2]?.life).toBe(38);
    expect(g.state.seats[0]?.life).toBe(lifeBefore);
    expect(g.state.seats[0]?.hand.length).toBe(handBefore);
    expect(
      g.events.some((e) => e.kind === 'damageDealt' && e.to.kind === 'player' && e.to.seat === 1),
    ).toBe(false);
    g.expect.invariants();
  });

  test('the mirror: the player stays in the game, so the Leech deals its damage, gains the life and draws', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: LEECH.name, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    const lifeBefore = g.state.seats[0]?.life ?? 0;
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('endOfCombat');
    expect(g.state.seats[1]?.life).toBe(37);
    expect(g.state.seats[2]?.life).toBe(38);
    expect(g.state.seats[0]?.life).toBe(lifeBefore + 3);
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 1);
  });
});

describe('the turn of a player who has left the game does not begin (CR 800.4k)', () => {
  test('seat 1 leaves during seat 0’s turn: the next turn is seat 2’s, then seat 3’s, then seat 0’s', () => {
    const g = game();
    g.act(0).pass();
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).concede();
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(2);
    g.advanceTo('end');
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(3);
    g.advanceTo('end');
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.invariants();
  });
});
