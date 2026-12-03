// Eldrazi Unbound deck, group B (the stack): Not of This World, read from its real Oracle text and run by the engine.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const NOT = real('Not of This World');
const KOZILEK = real('Kozilek, the Great Distortion');
const DESECRATE = real('Desecrate Reality');

test('every card is valid', () => {
  for (const card of [NOT, KOZILEK, DESECRATE] as readonly CardDefinition[])
    expect(validateCard(card)).toEqual([]);
});

const FILLER = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const COLOSSUS = 'SYNTHETIC Free Colossus'; // a 7/7 creature
const WALL = 'Wall of Stone';

describe('Not of This World', () => {
  // Seat 1 (the active player) casts a Bolt; seat 0 holds the counterspell with the given lands.
  const game = (lands: readonly string[]) =>
    scenario()
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS, COLOSSUS, ...lands)
      .seat(1)
      .hand('Lightning Bolt')
      .library(...FILLER)
      .battlefield('Mountain', 'Mountain', WALL)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();

  test('it counters a spell that targets a permanent of the caster', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('it counters a spell that targets a player or a permanent of another player only if one of its targets is a permanent of the caster', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { cast: 'Not of This World' });
  });

  test('a spell aimed at a permanent of its own controller is not a target', () => {
    const g = game(Array.from({ length: 7 }, () => 'Plains'));
    g.act(1).cast('Lightning Bolt', { targets: [{ name: WALL, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { cast: 'Not of This World' });
  });

  test('it counters an activated ability that targets a permanent of the caster', () => {
    const g = scenario()
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS, ...Array.from({ length: 7 }, () => 'Plains'))
      .seat(1)
      .library(...FILLER)
      .battlefield('SYNTHETIC Spark Pinger')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).activate('SYNTHETIC Spark Pinger', {
      targets: [{ name: BEARS, zone: 'battlefield' }],
    });
    g.act(1).pass();
    g.act(0).cast('Not of This World', {
      targets: [{ name: 'SYNTHETIC Spark Pinger (ability)', zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('it costs nothing when it targets a spell that targets a creature of the caster with power 7 or greater', () => {
    const g = game([]);
    g.act(1).cast('Lightning Bolt', {
      targets: [{ name: COLOSSUS, zone: 'battlefield' }],
      pay: true,
    });
    g.act(1).pass();
    g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'] });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Not of This World', 'graveyard', { seat: 0 });
  });

  test('it costs full price when the creature the spell targets has power below 7', () => {
    const g = game([]);
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.act(1).pass();
    // The question "may it be cast at all?" assumes the most favourable target (CR 601.2c comes before 601.2f); with the target chosen the full {7} is due and nothing pays it.
    expect(() =>
      g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true }),
    ).toThrow();
  });

  test('a creature of the opponent with power 7 does not reduce the cost, in a game of four seats', () => {
    const g = scenario({ seats: 4 })
      .define(NOT)
      .seat(0)
      .hand('Not of This World')
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(1)
      .hand('Lightning Bolt')
      .library(...FILLER)
      .battlefield('Mountain', COLOSSUS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast('Lightning Bolt', {
      targets: [{ name: COLOSSUS, zone: 'battlefield' }],
      pay: true,
    });
    g.act(1).pass();
    // The question "may it be cast at all?" assumes the most favourable target (CR 601.2c comes before 601.2f); with the target chosen the full {7} is due and nothing pays it.
    expect(() =>
      g.act(0).cast('Not of This World', { targets: ['Lightning Bolt'], pay: true }),
    ).toThrow();
  });
});

describe('Kozilek, the Great Distortion: the cast trigger', () => {
  const game = (hand: readonly string[]) =>
    scenario()
      .define(KOZILEK)
      .seat(0)
      .hand('Kozilek, the Great Distortion', ...hand)
      .library(...FILLER)
      .battlefield(...Array.from({ length: 5 }, () => 'Sol Ring'))
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const handSize = (g: ReturnType<typeof game>) => g.state.seats[0]?.hand.length;

  test('casting it with two other cards in hand draws five cards (seven less the two in hand)', () => {
    const g = game([BEARS, BEARS]);
    g.act(0).cast('Kozilek, the Great Distortion', { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(7);
  });

  test('casting it with no other card in hand draws seven cards', () => {
    const g = game([]);
    g.act(0).cast('Kozilek, the Great Distortion', { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(7);
  });

  test('with seven cards in hand the trigger does not draw (the hand does not count the spell)', () => {
    const g = game(Array.from({ length: 7 }, () => BEARS));
    g.act(0).cast('Kozilek, the Great Distortion', { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(7);
  });

  test('with more than seven cards in hand the trigger draws nothing', () => {
    const g = game(Array.from({ length: 8 }, () => BEARS));
    g.act(0).cast('Kozilek, the Great Distortion', { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(8);
  });

  test('the opponents hand does not matter in a game of three seats', () => {
    const g = scenario({ seats: 3 })
      .define(KOZILEK)
      .seat(0)
      .hand('Kozilek, the Great Distortion', BEARS)
      .library(...FILLER)
      .battlefield(...Array.from({ length: 5 }, () => 'Sol Ring'))
      .seat(1)
      .hand(BEARS, BEARS, BEARS)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Kozilek, the Great Distortion', { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(7);
    expect(g.state.seats[1]?.hand.length).toBe(3);
  });
});

describe('Desecrate Reality', () => {
  // Four seats: seat 0 casts it; each opponent has an even permanent (Mountain, 0; Grizzly Bears, 2) and an odd one (Wall of Stone, 3; Sol Ring, 1).
  const game = (land: 'Sol Ring' | 'Plains', seats: 3 | 4 = 4) => {
    const b = scenario({ seats })
      .define(DESECRATE)
      .seat(0)
      .hand('Desecrate Reality')
      .library(...FILLER)
      .battlefield(...Array.from({ length: land === 'Sol Ring' ? 4 : 7 }, () => land))
      .graveyard('Sol Ring', BEARS, 'Mountain')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, WALL, 'Mountain')
      .seat(2)
      .library(...FILLER)
      .battlefield('Mountain', 'Sol Ring', BEARS);
    const last =
      seats === 4
        ? b
            .seat(3)
            .library(...FILLER)
            .battlefield(BEARS, 'Sol Ring')
        : b;
    return last.at('precombatMain', { active: 0 }).build();
  };

  test('with three colorless mana spent it exiles an even permanent of each of three opponents and returns an odd card', () => {
    const g = game('Sol Ring');
    g.act(0).cast('Desecrate Reality', {
      targets: [
        { name: BEARS, zone: 'battlefield', seat: 1 },
        { name: BEARS, zone: 'battlefield', seat: 2 },
        { name: BEARS, zone: 'battlefield', seat: 3 },
      ],
      pay: true,
    });
    g.passAll();
    for (const seat of [1, 2, 3] as const) {
      g.expect.zone(BEARS, 'exile', { seat });
    }
    g.expect.zone(WALL, 'battlefield', { seat: 1 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with no colorless mana spent nothing returns', () => {
    const g = game('Plains');
    g.act(0).cast('Desecrate Reality', {
      targets: [
        { name: BEARS, zone: 'battlefield', seat: 1 },
        { name: BEARS, zone: 'battlefield', seat: 2 },
        { name: BEARS, zone: 'battlefield', seat: 3 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
  });

  test('a permanent with an odd mana value is not a target', () => {
    const g = game('Plains');
    expect(() =>
      g.act(0).cast('Desecrate Reality', {
        targets: [{ name: WALL, zone: 'battlefield', seat: 1 }],
        pay: true,
      }),
    ).toThrow();
  });

  test('a land has mana value zero, which is even', () => {
    const g = game('Plains', 3);
    g.act(0).cast('Desecrate Reality', {
      targets: [
        { name: 'Mountain', zone: 'battlefield', seat: 1 },
        { name: 'Mountain', zone: 'battlefield', seat: 2 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.zone('Mountain', 'exile', { seat: 1 });
    g.expect.zone('Mountain', 'exile', { seat: 2 });
  });

  test('at most one target of each opponent: two of the same opponent are refused', () => {
    const g = game('Plains', 3);
    expect(() =>
      g.act(0).cast('Desecrate Reality', {
        targets: [
          { name: BEARS, zone: 'battlefield', seat: 1 },
          { name: 'Mountain', zone: 'battlefield', seat: 1 },
        ],
        pay: true,
      }),
    ).toThrow();
  });
});

describe('Kozilek, the Great Distortion: the counter ability', () => {
  // Seat 0 has Kozilek and a hand; seat 1 (active) casts a spell of the given name from hand.
  const game = (hand: readonly string[], seats: 2 | 3 | 4 = 2) => {
    const b = scenario({ seats })
      .define(KOZILEK)
      .seat(0)
      .hand(...hand)
      .library(...FILLER)
      .battlefield('Kozilek, the Great Distortion')
      .seat(1)
      .hand('Lightning Bolt', BEARS)
      .library(...FILLER)
      .battlefield('Mountain', 'Mountain', 'Forest', 'Forest');
    const c = seats >= 3 ? b.seat(2).library(...FILLER) : b;
    const d = seats === 4 ? c.seat(3).library(...FILLER) : c;
    return d.at('precombatMain', { active: 1, turn: 2 }).build();
  };

  test('discarding a card with the mana value of the spell counters it', () => {
    // Lightning Bolt costs {R}: mana value 1; Sol Ring costs {1}.
    const g = game(['Sol Ring', 'Plains']);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(0).activate('Kozilek, the Great Distortion', {
      targets: ['Lightning Bolt'],
    });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.zone('Plains', 'hand', { seat: 0 });
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.invariants();
  });

  test('a land has mana value 0, so it matches a spell of mana value 0 only', () => {
    const g = game(['Plains']);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { activate: 'Kozilek, the Great Distortion' });
  });

  test('it cannot be activated when no spell has the mana value of a card in the hand', () => {
    const g = game(['Grizzly Bears']);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.expect.illegal(0, { activate: 'Kozilek, the Great Distortion' });
  });

  test('in a game of four seats the card discarded is the one that matches the spell', () => {
    const g = game(['Grizzly Bears', 'Sol Ring'], 4);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.act(0).activate('Kozilek, the Great Distortion', { targets: ['Lightning Bolt'] });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
