// Corrupting Influence deck, group 1: amounts of poison counters. "~ gets +1/+1 for each poison counter your opponents have." (Mycosynth Fiend, Vishgraz), "At the beginning of your upkeep, create
// a 1/1 green Phyrexian Insect creature token with infect for each poison counter your opponents have." (Phyrexian Swarmlord) and "Each opponent gets a poison counter. Then each creature your
// opponents control gets -1/-1 until end of turn for each poison counter its controller has." (Phyresis Outbreak). Imported through the grammar (never a fixture), defined in an engine scenario
// and played through applyAction in games of three and four seats. Names start with "SYNTHETIC"; the wording is that of the real cards, taken from the golden corpus.
// Rules pinned: CR 122.1 (poison counters are on a player), CR 102.2 (the opponents of a player in a multiplayer game), CR 613.4c and 611.3a (a static +N/+N follows the board), CR 608.2c and 611.2c
// (the count of an effect is worked out as it resolves, and the creatures it affects are fixed then), CR 800.4a (a player who has left the game has no poison counters to count), CR 514.2.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FIEND = parsed(
  'SYNTHETIC Parsed Fiend',
  'Artifact Creature — Phyrexian Horror',
  '~ gets +1/+1 for each poison counter your opponents have.',
  { manaCost: '{4}', power: '2', toughness: '2' },
);
const SWARMLORD = parsed(
  'SYNTHETIC Parsed Swarmlord',
  'Creature — Phyrexian Insect',
  'Infect\nAt the beginning of your upkeep, create a 1/1 green Phyrexian Insect creature token with infect for each poison counter your opponents have.',
  { manaCost: '{3}{G}{G}', colors: ['G'], power: '4', toughness: '4' },
);
const OUTBREAK = parsed(
  'SYNTHETIC Parsed Outbreak',
  'Sorcery',
  'Each opponent gets a poison counter. Then each creature your opponents control gets -1/-1 until end of turn for each poison counter its controller has.',
  { manaCost: '{2}{B}', colors: ['B'] },
);
const LIBRARY = Array.from({ length: 20 }, () => 'Island');

describe('the lowering', () => {
  test('the static bonus counts the poison counters of the opponents, one for each', () => {
    expect(FIEND.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'this' },
        power: { kind: 'opponentsPoisonCounters' },
        toughness: { kind: 'opponentsPoisonCounters' },
      },
    });
  });

  test('the token count is the poison counters of the opponents', () => {
    expect(JSON.stringify(SWARMLORD.faces[0]?.abilities)).toContain(
      '"count":{"kind":"opponentsPoisonCounters"}',
    );
  });

  test('the sorcery gives each opponent a counter, then shrinks each creature by the poison of its controller', () => {
    expect(JSON.stringify(OUTBREAK.faces[0]?.spell)).toContain('"kind":"givePoison"');
    expect(JSON.stringify(OUTBREAK.faces[0]?.spell)).toContain(
      '"power":{"kind":"affectedControllerPoison","factor":-1}',
    );
  });
});

describe('Mycosynth Fiend: played in a four-seat game', () => {
  const board = (poison: readonly [number, number, number]) =>
    scenario({ seats: 4 })
      .define(FIEND)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(FIEND.name)
      .seat(1)
      .poison(poison[0])
      .library(...LIBRARY)
      .seat(2)
      .poison(poison[1])
      .library(...LIBRARY)
      .seat(3)
      .poison(poison[2])
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('no poison counters: 2/2', () => {
    board([0, 0, 0]).expect.pt(FIEND.name, 2, 2);
  });

  test('the counters of every opponent are added', () => {
    board([1, 0, 4]).expect.pt(FIEND.name, 7, 7);
  });

  test('the poison counters of the controller do not count', () => {
    const g = scenario({ seats: 3 })
      .define(FIEND)
      .seat(0)
      .poison(5)
      .library(...LIBRARY)
      .battlefield(FIEND.name)
      .seat(1)
      .poison(2)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(FIEND.name, 4, 4);
  });

  test('the opponent in front of the controller is read through the controller, not the seat order', () => {
    // The Fiend of seat 2: its opponents are seats 0, 1 and 3.
    const g = scenario({ seats: 4 })
      .define(FIEND)
      .seat(0)
      .poison(3)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .poison(8)
      .library(...LIBRARY)
      .battlefield(FIEND.name)
      .seat(3)
      .poison(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(FIEND.name, 6, 6);
  });
});

describe('Phyrexian Swarmlord: played in a three-seat game', () => {
  const upkeep = (poison: readonly [number, number]) => {
    const g = scenario({ seats: 3 })
      .define(SWARMLORD)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SWARMLORD.name)
      .seat(1)
      .poison(poison[0])
      .library(...LIBRARY)
      .seat(2)
      .poison(poison[1])
      .library(...LIBRARY)
      .at('precombatMain', { active: 2, turn: 4 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 0 });
    g.passAll();
    return g;
  };

  test('one token for each poison counter the opponents have between them, each with infect', () => {
    const g = upkeep([2, 1]);
    const insects = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(insects).toHaveLength(3);
    for (const nth of [0, 1, 2]) {
      g.expect.derived({ name: 'Phyrexian Insect', nth }, { keywords: ['infect'], colors: ['G'] });
      g.expect.pt({ name: 'Phyrexian Insect', nth }, 1, 1);
    }
    g.expect.invariants();
  });

  test('no poison counters: no token', () => {
    const g = upkeep([0, 0]);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.token !== null),
    ).toHaveLength(0);
  });
});

describe('Phyresis Outbreak: played in a four-seat game', () => {
  const board = () =>
    scenario({ seats: 4 })
      .define(OUTBREAK)
      .seat(0)
      .poison(6)
      .library(...LIBRARY)
      .hand(OUTBREAK.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Wall of Stone')
      .seat(2)
      .poison(1)
      .library(...LIBRARY)
      .battlefield('Wall of Stone')
      .seat(3)
      .poison(2)
      .library(...LIBRARY)
      .battlefield('Wall of Stone', 'Typhoid Rats')
      .at('precombatMain', { active: 0 })
      .build();

  test('each opponent gets a counter, then each creature of theirs shrinks by the counters its own controller has', () => {
    const g = board();
    g.act(0).cast(OUTBREAK.name, { pay: true });
    g.passAll();
    expect(g.state.seats.map((s) => s.poison)).toEqual([6, 1, 2, 3]);
    g.expect.pt('Grizzly Bears', 2, 2);
    // Wall of Stone 0/8: seat 1 has 1 counter, seat 2 has 2, seat 3 has 3.
    g.expect.pt({ name: 'Wall of Stone', seat: 1 }, -1, 7);
    g.expect.pt({ name: 'Wall of Stone', seat: 2 }, -2, 6);
    g.expect.pt({ name: 'Wall of Stone', seat: 3 }, -3, 5);
    // Typhoid Rats 1/1 of seat 3, who has 3 counters, dies.
    g.expect.noObject('Typhoid Rats', { zone: 'battlefield' });
  });

  test('it wears off at the end of the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(OUTBREAK.name, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt({ name: 'Wall of Stone', seat: 1 }, 0, 8);
  });
});
