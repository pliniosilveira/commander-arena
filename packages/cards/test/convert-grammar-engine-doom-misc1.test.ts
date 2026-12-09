// Doom Prevails deck, group "misc1": Batroc the Leaper, Tri-Sentinel (Act of Vengeance), Killmonger (Ruthless Usurper), The Frightful Four and Lady Loki (Agent of Chaos), read from their REAL
// Oracle text (the corpus's golden.jsonl) by the grammar alone and run by the engine through applyAction, in games of two, three and four seats. The cards around them are the engine's fixtures.
// Pins: CR 702.33 (kicker, multikicker), CR 122.6 (enters with counters), CR 115.1 and 601.2c (up to N targets), CR 603.2c (each opponent, that player), CR 603.4 (first spell each turn),
// CR 701.21 (sacrifice), CR 111.10 (Treasure), CR 608.2g (exiled from the stack, the spell never resolves), CR 118.9 (cast without paying), CR 400.7.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BATROC = real('Batroc the Leaper');
const TRI = real('Tri-Sentinel, Act of Vengeance');
const KILL = real('Killmonger, Ruthless Usurper');
const FOUR = real('The Frightful Four');
const LOKI = real('Lady Loki, Agent of Chaos');
const MOLECULE = real('Molecule Man'); // {6} Villain creature, mana value 6

const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const SERRA = 'Serra Angel'; // {3}{W}{W} 4/4, mana value 5
const BOLT = 'Lightning Bolt'; // {R} instant, mana value 1
const DIVINATION = 'Divination'; // {2}{U} sorcery, mana value 3
const RING = 'Sol Ring'; // {1} artifact
const FILLER = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;
type Seat = 0 | 1 | 2 | 3;

describe('the five cards are valid and read as the nodes the engine runs', () => {
  for (const def of [BATROC, TRI, KILL, FOUR, LOKI]) {
    test(`${def.name} validates`, () => {
      expect(validateCard(def)).toEqual([]);
    });
  }

  test('Batroc: multikicker, counters per kick, and up to X targets where X is the kicks', () => {
    const json = JSON.stringify(BATROC.faces[0]);
    expect(json).toContain('"timesKicked"');
    expect(json).toContain('"upToAmount"');
  });

  test('Tri-Sentinel: one target slot per opponent, up to one creature that player controls', () => {
    const json = JSON.stringify(TRI.faces[0]?.abilities);
    expect(json).toContain('"onePerOpponent":true');
  });

  test('The Frightful Four: the first noncreature spell of an opponent each turn', () => {
    expect(FOUR.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: expect.objectContaining({ kind: 'castSpell', by: 'opponent', firstOfKind: true }),
      }),
    );
  });

  test('Lady Loki: first instant, sorcery or Villain spell each turn', () => {
    const json = JSON.stringify(LOKI.faces[0]?.abilities);
    expect(json).toContain('"firstOfKind":true');
    expect(json).toContain('"exileUntilFound"');
    expect(json).toContain('"foundOnly":true');
    expect(json).toContain('"castFree"');
  });
});

describe('Batroc the Leaper: multikicker {2}, counters, and damage to up to X targets', () => {
  const board = (seats: 2 | 3 | 4): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(BATROC)
      .seat(0)
      .life(20)
      .hand(BATROC.name)
      .battlefield('Mountain', { count: 8 })
      .library(...FILLER);
    for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).life(20);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('unkicked: no counters and no targets', () => {
    const g = board(2);
    g.act(0).cast(BATROC.name, { pay: true, kicks: 0 });
    g.passAll();
    g.expect.zone(BATROC.name, 'battlefield', { seat: 0 });
    g.expect.pt(BATROC.name, 2, 2);
    g.expect.life(1, 20);
    g.expect.invariants();
  });

  test('kicked twice: two +1/+1 counters and 4 damage to each of two chosen targets, players included', () => {
    const g = board(3);
    g.act(0).cast(BATROC.name, { pay: true, kicks: 2 });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 }, { player: 2 });
    g.passAll();
    g.expect.pt(BATROC.name, 4, 4);
    g.expect.life(1, 16);
    g.expect.life(2, 16);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('kicked once: one target may be chosen, and fewer targets are allowed', () => {
    const g = board(4);
    g.act(0).cast(BATROC.name, { pay: true, kicks: 1 });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.pt(BATROC.name, 3, 3);
    g.expect.life(3, 17);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
  });
});

describe('Tri-Sentinel, Act of Vengeance: 3 damage to up to one creature of each opponent', () => {
  const board = (seats: 2 | 3 | 4, victims: readonly (readonly string[])[]): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(TRI)
      .seat(0)
      .life(20)
      .hand(TRI.name)
      .battlefield('Mountain', { count: 7 })
      .battlefield(...(victims[0] ?? []))
      .library(...FILLER);
    for (let s = 1; s < seats; s++)
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .battlefield(...(victims[s] ?? []))
        .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('two players: the opponent’s creature takes 3', () => {
    const g = board(2, [[BEARS], [BEARS]]);
    g.act(0).cast(TRI.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('three players: one target for each opponent, and only those', () => {
    const g = board(3, [[BEARS], [BEARS], [BEARS]]);
    g.act(0).cast(TRI.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: BEARS, seat: 1 }, { name: BEARS, seat: 2 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('four players: an opponent without a creature is skipped, the others still get hit', () => {
    const g = board(4, [[], [SERRA], [], [BEARS]]);
    g.act(0).cast(TRI.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: SERRA, seat: 1 }, { name: BEARS, seat: 3 });
    g.passAll();
    g.expect.zone(SERRA, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 3 });
  });
});

describe('Killmonger, Ruthless Usurper: pump per artifact of the defending player, sacrifice and Treasure', () => {
  const board = (seats: 2 | 3 | 4, artifacts: readonly (readonly string[])[]): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(KILL)
      .seat(0)
      .life(20)
      .battlefield(KILL.name)
      .battlefield(RING)
      .library(...FILLER);
    for (let s = 1; s < seats; s++)
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .battlefield(...(artifacts[s] ?? []))
        .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the pump counts the artifacts of the player attacked, not of the others or of its controller', () => {
    const g = board(3, [[], [RING, RING], [RING]]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(KILL.name, { player: 1 });
    g.passAll();
    g.expect.pt(KILL.name, 5, 3);
  });

  test('combat damage: that player sacrifices an artifact and the controller creates a Treasure', () => {
    const g = board(2, [[], [RING]]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(KILL.name, { player: 1 });
    g.advanceTo('postcombatMain');
    g.expect.life(1, 16);
    g.expect.zone(RING, 'graveyard', { seat: 1 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('four players: only the player damaged sacrifices', () => {
    const g = board(4, [[], [RING], [RING], [RING]]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(KILL.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.zone(RING, 'graveyard', { seat: 2 });
    g.expect.zone(RING, 'battlefield', { seat: 1 });
    g.expect.zone(RING, 'battlefield', { seat: 3 });
  });
});

describe('The Frightful Four: an opponent’s first noncreature spell each turn costs that player life', () => {
  const board = (seats: 2 | 3 | 4, active: Seat): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(FOUR)
      .seat(0)
      .life(20)
      .battlefield(FOUR.name)
      .hand(DIVINATION, BOLT)
      .battlefield('Mountain', { count: 4 })
      .battlefield('Island', { count: 4 })
      .library(...FILLER);
    for (let s = 1; s < seats; s++)
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .hand(DIVINATION, BOLT, BEARS)
        .battlefield('Island', { count: 4 })
        .battlefield('Mountain', { count: 4 })
        .battlefield('Forest', { count: 2 })
        .library(...FILLER);
    return b.at('precombatMain', { active, turn: 3 }).build();
  };

  test('the opponent loses life equal to the mana value of its first noncreature spell, not of the second', () => {
    const g = board(2, 1);
    g.act(1).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.act(1).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.invariants();
  });

  test('a creature spell does not count: the first noncreature spell still triggers after it', () => {
    const g = board(2, 1);
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
    g.act(1).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('its controller’s own spell does not trigger it', () => {
    const g = board(2, 0);
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 20);
  });

  test('three players: only the caster loses life', () => {
    const g = board(3, 2);
    g.act(2).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(2, 17);
    g.expect.life(1, 20);
    g.expect.life(0, 20);
  });

  test('four players: each opponent has its own first spell each turn', () => {
    const g = board(4, 3);
    g.act(3).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(3, 17);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
  });
});

describe('Lady Loki, Agent of Chaos: the first instant, sorcery or Villain spell each turn is exiled for a free cast', () => {
  const board = (
    seats: 2 | 3 | 4,
    library: readonly string[],
    hand: readonly string[] = [BOLT],
  ): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(LOKI)
      .define(MOLECULE)
      .seat(0)
      .life(20)
      .battlefield(LOKI.name)
      .hand(...hand)
      .battlefield('Mountain', { count: 6 })
      .battlefield('Island', { count: 3 })
      .battlefield('Forest', { count: 2 })
      .library(...library, ...FILLER);
    for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).life(20);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const bolt = (g: ScenarioGame) => {
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
  };

  test('the spell is exiled and never resolves; lands above the found card stay exiled; each opponent takes the difference', () => {
    const g = board(2, ['Forest', 'Forest', SERRA]);
    bolt(g);
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    // Bolt (1) against Serra Angel (5): 4 damage to the opponent, and the Bolt did not deal its own 3.
    g.expect.life(1, 16);
    g.expect.invariants();
  });

  test('the difference is absolute: a found card cheaper than the spell deals the same', () => {
    const g = board(2, ['Isamaru, Hound of Konda'], [DIVINATION]);
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.life(1, 18);
  });

  test('the found card may be cast for free, or declined', () => {
    const g = board(2, [SERRA]);
    bolt(g);
    g.passAll();
    g.act(0).chooseCards({ name: SERRA, zone: 'exile' });
    g.passAll();
    g.expect.zone(SERRA, 'battlefield', { seat: 0 });
    const h = board(2, [SERRA]);
    bolt(h);
    h.passAll();
    h.act(0).chooseCards();
    h.expect.zone(SERRA, 'exile', { seat: 0 });
  });

  test('a Villain creature spell counts, and only the first of the turn', () => {
    const g = board(2, [BEARS, BEARS], [MOLECULE.name, BOLT]);
    g.act(0).cast(MOLECULE.name, { pay: true });
    g.passAll();
    g.expect.zone(MOLECULE.name, 'exile', { seat: 0 });
    // 6 against 2.
    g.expect.life(1, 16);
    g.act(0).chooseCards();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 13);
  });

  test('a creature that is not a Villain does not trigger it', () => {
    const g = board(2, [SERRA], [BEARS]);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.life(1, 20);
  });

  test('no nonland card found: no damage', () => {
    const g = scenario()
      .define(LOKI)
      .seat(0)
      .life(20)
      .battlefield(LOKI.name)
      .hand(BOLT)
      .battlefield('Mountain', { count: 6 })
      .library('Forest', 'Forest')
      .seat(1)
      .life(20)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    bolt(g);
    g.passAll();
    g.expect.life(1, 20);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('three and four players: every opponent takes the difference', () => {
    for (const seats of [3, 4] as const) {
      const g = board(seats, [SERRA]);
      bolt(g);
      g.passAll();
      for (let s = 1; s < seats; s++) g.expect.life(s, 16);
      g.expect.life(0, 20);
    }
  });
});
