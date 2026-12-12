// Buckle Up deck (Vehicles that animate other Vehicles): Mobilizer Mech, Peacewalker Colossus, Katsumasa, the Animator and Armed and Armored,
// read from their real Oracle text and run by the engine.
// Pins: CR 301.7 (a Vehicle that becomes a creature is an artifact creature with its printed power and toughness), CR 613.1d (the card types of "becomes an artifact creature" are added,
// CR 205.1b), CR 611.2a (until end of turn), CR 115.1 and 109.1 ("another"/"other" leaves out the source). CR text was not available in the session that wrote these tests (no
// docs/rules/comprehensive-rules.txt): the numbers are those the repository's own parser rules already cite.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const MOBILIZER = real('Mobilizer Mech'); // artifact Vehicle 3/4 flying, Crew 3
const COLOSSUS = real('Peacewalker Colossus'); // {1}{W}: another target Vehicle you control becomes an artifact creature
const KATSUMASA = real('Katsumasa, the Animator');
const ARMED = real('Armed and Armored');
const BEARS = 'Grizzly Bears';
const BLADE = 'SYNTHETIC Blade'; // Equipment, +2/+0
const CLOAK = 'SYNTHETIC Cloak'; // Equipment, +0/+2
const DWARF = 'SYNTHETIC Hammer Dwarf'; // 3/3 Dwarf Cleric
const WAGON = 'SYNTHETIC Rattle Wagon';
const SKIFF = 'SYNTHETIC Scout Skiff';

describe('Mobilizer Mech: whenever it becomes crewed, up to one other target Vehicle you control becomes an artifact creature', () => {
  const board = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .define(MOBILIZER)
      .library('Forest', { count: 8 })
      .battlefield(MOBILIZER.name, WAGON)
      .battlefield(BEARS, { count: 2 });
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library('Forest', { count: 8 });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([2, 3] as const)(
    'the other Vehicle becomes a creature until end of turn (%i seats)',
    (seats) => {
      const g = board(seats);
      g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact'] });
      g.act(0).activate(MOBILIZER.name);
      g.act(0).choosePermanents(`${BEARS}[0]`, `${BEARS}[1]`);
      g.passAll();
      g.act(0).chooseTargets(WAGON);
      g.passAll();
      g.expect.derived(MOBILIZER.name, { types: ['artifact', 'creature'] });
      g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact', 'creature'] });
      g.expect.pt({ name: WAGON, seat: 0 }, 4, 4);
      g.advanceTo('cleanup');
      g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact'] });
      g.expect.invariants();
    },
  );

  test('the trigger is "up to one": the Vehicle that was crewed is not a legal target of it (it says "other")', () => {
    const g = board();
    g.act(0).activate(MOBILIZER.name);
    g.act(0).choosePermanents(`${BEARS}[0]`, `${BEARS}[1]`);
    g.passAll();
    expect(() => g.act(0).chooseTargets(MOBILIZER.name)).toThrow();
  });
});

describe('Peacewalker Colossus: {1}{W}: another target Vehicle you control becomes an artifact creature until end of turn', () => {
  const board = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .define(COLOSSUS)
      .library('Forest', { count: 8 })
      .battlefield(COLOSSUS.name, WAGON, SKIFF, 'Plains', 'Plains');
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library('Forest', { count: 8 });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([2, 3] as const)('animates the chosen Vehicle only (%i seats)', (seats) => {
    const g = board(seats);
    g.act(0).activate(COLOSSUS.name, { targets: [WAGON], pay: true });
    g.passAll();
    g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact', 'creature'] });
    g.expect.derived({ name: SKIFF, seat: 0 }, { types: ['artifact'] });
    g.expect.pt({ name: WAGON, seat: 0 }, 4, 4);
    g.advanceTo('cleanup');
    g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact'] });
  });

  test('it cannot target itself ("another")', () => {
    const g = board();
    expect(() =>
      g.act(0).activate(COLOSSUS.name, { targets: [COLOSSUS.name], pay: true }),
    ).toThrow();
  });

  test('an opponent\'s Vehicle is not a legal target ("you control")', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(COLOSSUS)
      .battlefield(COLOSSUS.name, 'Plains', 'Plains')
      .seat(1)
      .battlefield(WAGON)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() => g.act(0).activate(COLOSSUS.name, { targets: [WAGON], pay: true })).toThrow();
  });
});

describe('Katsumasa, the Animator: target noncreature artifact becomes an artifact creature with flying; a non-Vehicle has base 1/1', () => {
  const board = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .define(KATSUMASA)
      .library('Forest', { count: 8 })
      .battlefield(
        KATSUMASA.name,
        WAGON,
        BLADE,
        'Island',
        'Island',
        'Island',
        'Island',
        'Island',
        'Island',
      );
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library('Forest', { count: 8 });
    return b.at('precombatMain', { active: 0 }).build();
  };
  // Katsumasa's own upkeep trigger asks for targets when the next turn of seat 0 begins: answer it with none ("up to three") and the turn has ended.
  const nextTurn = (g: ReturnType<typeof board>): void => {
    try {
      g.advanceTo('cleanup');
    } catch {
      g.act(0).chooseTargets();
    }
  };
  const ability = (_g: ReturnType<typeof board>): number =>
    (KATSUMASA.faces[0]?.abilities ?? []).findIndex((a) => a.kind === 'activated');

  test.each([2, 3] as const)(
    'a non-Vehicle artifact becomes a 1/1 flying artifact creature until end of turn (%i seats)',
    (seats) => {
      const g = board(seats);
      g.act(0).activate(KATSUMASA.name, { ability: ability(g), targets: [BLADE], pay: true });
      g.passAll();
      g.expect.derived(BLADE, {
        types: ['artifact', 'creature'],
        subtypes: ['Equipment'],
        keywords: ['equip', 'flying'],
      });
      g.expect.pt(BLADE, 1, 1);
      nextTurn(g);
      g.expect.derived(BLADE, {
        types: ['artifact'],
        subtypes: ['Equipment'],
        keywords: ['equip'],
      });
    },
  );

  test('a Vehicle keeps its own power and toughness (the 1/1 is for a non-Vehicle only)', () => {
    const g = board();
    g.act(0).activate(KATSUMASA.name, { ability: ability(g), targets: [WAGON], pay: true });
    g.passAll();
    g.expect.derived(
      { name: WAGON, seat: 0 },
      { types: ['artifact', 'creature'], keywords: ['flying', 'crew'] },
    );
    g.expect.pt({ name: WAGON, seat: 0 }, 4, 4);
  });

  test('a creature is not a legal target ("noncreature artifact")', () => {
    const g = board();
    g.act(0).activate(KATSUMASA.name, { ability: ability(g), targets: [WAGON], pay: true });
    g.passAll();
    expect(() =>
      g.act(0).activate(KATSUMASA.name, { ability: ability(g), targets: [WAGON], pay: true }),
    ).toThrow();
  });

  test('an opponent\'s artifact is not a legal target ("you control")', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(KATSUMASA)
      .battlefield(KATSUMASA.name, 'Island', 'Island', 'Island')
      .seat(1)
      .battlefield(BLADE)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() =>
      g.act(0).activate(KATSUMASA.name, { ability: ability(g), targets: [BLADE], pay: true }),
    ).toThrow();
  });
});

describe('Armed and Armored: Vehicles you control become artifact creatures, then Equipment goes onto a chosen Dwarf', () => {
  const board = (
    seats: 2 | 3 = 2,
    own: readonly string[] = [WAGON, SKIFF, DWARF, BLADE, CLOAK],
  ) => {
    let b = scenario({ seats })
      .seat(0)
      .define(ARMED)
      .library('Forest', { count: 8 })
      .hand(ARMED.name)
      .battlefield(...own, 'Plains', 'Plains', 'Plains');
    for (let s = 1; s < seats; s += 1) {
      b = b.seat(s as 1 | 2).library('Forest', { count: 8 });
      if (s === 1) b = b.battlefield(WAGON);
    }
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([2, 3] as const)(
    'every Vehicle of mine becomes a creature, the chosen Dwarf wears the Equipment (%i seats)',
    (seats) => {
      const g = board(seats);
      g.act(0).cast(ARMED.name).pay();
      g.passAll();
      g.act(0).choosePermanents(DWARF);
      g.act(0).choosePermanents(BLADE, CLOAK);
      g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact', 'creature'] });
      g.expect.derived({ name: SKIFF, seat: 0 }, { types: ['artifact', 'creature'] });
      g.expect.attached(BLADE, DWARF);
      g.expect.attached(CLOAK, DWARF);
      g.expect.pt(DWARF, 5, 5);
      g.advanceTo('cleanup');
      g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact'] });
      g.expect.derived({ name: SKIFF, seat: 0 }, { types: ['artifact'] });
      // The Equipment stays attached: only the Vehicles' animation wears off.
      g.expect.attached(BLADE, DWARF);
    },
  );

  test("an opponent's Vehicle does not become a creature", () => {
    const g = board(2);
    g.act(0).cast(ARMED.name).pay();
    g.passAll();
    g.act(0).choosePermanents(DWARF);
    g.act(0).choosePermanents(BLADE);
    g.expect.derived({ name: WAGON, seat: 1 }, { types: ['artifact'] });
  });

  test('"any number" includes none: no Equipment is attached when none is chosen', () => {
    const g = board();
    g.act(0).cast(ARMED.name).pay();
    g.passAll();
    g.act(0).choosePermanents(DWARF);
    g.act(0).choosePermanents();
    g.expect.attached(BLADE, null);
    g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact', 'creature'] });
  });

  test('with no Vehicles and no Dwarf it can still be cast and resolves (ruling 2021-02-05)', () => {
    const g = board(2, []);
    g.act(0).cast(ARMED.name).pay();
    g.passAll();
    g.expect.zone(ARMED.name, 'graveyard', { seat: 0 });
    g.expect.derived({ name: WAGON, seat: 1 }, { types: ['artifact'] });
    g.expect.invariants();
  });

  test('with Equipment but no Dwarf, whatever is chosen has nothing to attach to', () => {
    const g = board(2, [BLADE]);
    g.act(0).cast(ARMED.name).pay();
    g.passAll();
    g.act(0).choosePermanents(BLADE);
    g.expect.attached(BLADE, null);
    g.expect.invariants();
  });

  test('with Vehicles but no Dwarf the Vehicles still become creatures and nothing is attached', () => {
    const g = board(2, [WAGON, BLADE]);
    g.act(0).cast(ARMED.name).pay();
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.derived({ name: WAGON, seat: 0 }, { types: ['artifact', 'creature'] });
    g.expect.attached(BLADE, null);
  });
});

describe('grammar: what is not read stays whole and unsupported (SYNTHETIC variants)', () => {
  test.each([
    [
      'another duration for the group',
      'Vehicles you control become artifact creatures until your next turn.',
      'instant',
    ],
    [
      '"all" in place of the plain plural',
      'All Vehicles become artifact creatures until end of turn.',
      'instant',
    ],
    [
      'Equipment of an opponent',
      'Choose a Dwarf you control. Attach any number of Equipment an opponent controls to it.',
      'instant',
    ],
    [
      'a duration other than the turn for the single Vehicle',
      '{1}{W}: Another target Vehicle you control becomes an artifact creature until your next turn.',
      'creature',
    ],
    [
      'keywords with a duration of their own',
      "{2}{U}: Until end of turn, target noncreature artifact you control becomes an artifact creature and gains flying until end of turn. If it's not a Vehicle, it has base power and toughness 1/1 until end of turn.",
      'creature',
    ],
  ] as const)('%s is dropped whole', (_label, text, type) => {
    expect(dropped(text, type).text).toBe(text);
  });

  test('the second sentence of Katsumasa, the Animator lowers to a conditional of a negated object test', () => {
    const [ability] = readAll(
      "{2}{U}: Until end of turn, target noncreature artifact you control becomes an artifact creature and gains flying. If it's not a Vehicle, it has base power and toughness 1/1 until end of turn.",
      'creature',
    ).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"conditional"');
    expect(json).toContain('"not"');
    expect(json).toContain('"objectMatches"');
  });
});
