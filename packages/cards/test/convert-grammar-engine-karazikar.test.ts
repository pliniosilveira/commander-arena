// Karazikar, the Eye Tyrant through the grammar as a card with no override and played through applyAction with four seats, so the nodes the parser writes are what the engine runs.
// The name and the lines are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Healer's Hawk, a SYNTHETIC vanilla planeswalker).
// Pins: CR 508.1b (an attack at a planeswalker is not an attack at its controller), CR 508.6, CR 603.2c (a batch of attackers triggers once), and that "the attacking player" is the
// opponent who declared the attackers, not the controller of the ability or the player attacked. The first ability: "that player" of "whenever you attack a player" is the player
// attacked (CR 508.6), once for each player attacked, so its target is a creature of that player and never one of the attacker's own.
import type { ObjectId, SeatId } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const KARAZIKAR = parsed(
  'Karazikar, the Eye Tyrant',
  'Legendary Creature — Beholder',
  'Whenever you attack a player, tap target creature that player controls and goad it. (Until your next turn, that creature attacks each combat if able and attacks a player other than you if able.)\nWhenever an opponent attacks another one of your opponents, you and the attacking player each draw a card and lose 1 life.',
  { manaCost: '{3}{B}{R}', colors: ['B', 'R'], power: '5', toughness: '5' },
);

/** Seat 0 has Karazikar, seat 2 a planeswalker; seat 1 is the active player with the Bears and the Hawk; seat 3 has nothing. */
const table = () => {
  const g = scenario({ seats: 4 })
    .define(KARAZIKAR)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(KARAZIKAR.name)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, HAWK)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(WALKER)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
};

describe('Karazikar, the Eye Tyrant (CR 508.1b, 508.6, 603.2c)', () => {
  test('the card is read whole', () => {
    expect(KARAZIKAR.faces[0]?.abilities).toHaveLength(2);
  });

  test('an opponent attacks another opponent: Karazikar and the attacker each draw and lose 1 life, the others do not', () => {
    const g = table();
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 0);
    g.expect.handSize(3, 0);
    g.expect.life(0, 39);
    g.expect.life(1, 39);
    g.expect.life(2, 40);
    g.expect.life(3, 40);
  });

  test('two creatures at two other opponents are one declaration: it triggers once', () => {
    const g = table();
    g.act(1).declareAttackers([
      { attacker: BEARS, target: { player: 2 } },
      { attacker: HAWK, target: { player: 3 } },
    ]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.life(0, 39);
    g.expect.life(1, 39);
  });

  test('an attack at the controller of Karazikar does not trigger it', () => {
    const g = table();
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.handSize(1, 0);
    g.expect.life(0, 40);
    g.expect.life(1, 40);
  });

  test("an attack at another opponent's planeswalker is not an attack at that opponent (CR 508.1b)", () => {
    const g = table();
    g.act(1).declareAttackers([{ attacker: BEARS, target: WALKER }]);
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.handSize(1, 0);
  });

  test('an attack at the controller together with one at another opponent still triggers once', () => {
    const g = table();
    g.act(1).declareAttackers([
      { attacker: BEARS, target: { player: 0 } },
      { attacker: HAWK, target: { player: 3 } },
    ]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.life(0, 39);
    g.expect.life(1, 39);
  });

  // The first ability, with Karazikar's controller attacking.
  const attackingTable = (seats: 2 | 4) => {
    let b = scenario({ seats })
      .define(KARAZIKAR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KARAZIKAR.name, HAWK)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, HAWK);
    if (seats === 4) {
      b = b
        .seat(2)
        .library(...LIBRARY)
        .battlefield(BEARS, HAWK)
        .seat(3)
        .library(...LIBRARY);
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };

  /** The objects the pending target decision offers, with their controllers. */
  const offered = (g: ScenarioGame): { id: ObjectId; controller: SeatId }[] => {
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`no target decision: ${d?.kind ?? 'none'}`);
    return d.specs.flatMap((s) =>
      s.legal.flatMap((t) =>
        t.kind === 'object'
          ? [
              {
                id: t.id,
                controller: g.view(0).battlefield.find((o) => o.id === t.id)?.controller ?? -1,
              },
            ]
          : [],
      ),
    );
  };

  test('you attack a player: the target is a creature that player controls, tapped and goaded by you (CR 508.6, 701.15a)', () => {
    const g = attackingTable(2);
    g.act(0).declareAttackers([{ attacker: HAWK, target: { player: 1 } }]);
    const bears = g.id({ name: BEARS, seat: 1 });
    expect(offered(g).map((o) => o.controller)).toEqual([1, 1]);
    expect(offered(g).map((o) => o.id)).toContain(bears);
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.expect.tapped({ name: BEARS, seat: 1 });
    g.expect.tapped(KARAZIKAR.name, false);
    expect(g.view(0).battlefield.find((o) => o.id === bears)?.goadedBy).toEqual([0]);
  });

  test('you attack two players: one trigger for each, each targeting a creature of the player it is about (CR 603.2c)', () => {
    const g = attackingTable(4);
    g.act(0).declareAttackers([
      { attacker: HAWK, target: { player: 1 } },
      { attacker: KARAZIKAR.name, target: { player: 2 } },
    ]);
    // Two triggers of one source at once: their controller orders them (CR 603.3b), then chooses each one's target.
    g.act(0).orderTriggers(0, 1);
    const first = offered(g);
    const firstSeat = first[0]?.controller;
    expect([1, 2]).toContain(firstSeat);
    expect(first.map((o) => o.controller)).toEqual([firstSeat, firstSeat]);
    g.act(0).chooseTargets({ name: BEARS, seat: firstSeat as SeatId });
    const second = offered(g);
    expect(second.map((o) => o.controller)).toEqual(firstSeat === 1 ? [2, 2] : [1, 1]);
    g.act(0).chooseTargets({ name: BEARS, seat: firstSeat === 1 ? 2 : 1 });
    g.passAll();
    g.expect.tapped({ name: BEARS, seat: 1 });
    g.expect.tapped({ name: BEARS, seat: 2 });
  });
});
