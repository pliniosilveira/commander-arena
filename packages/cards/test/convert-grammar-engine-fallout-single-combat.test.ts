// Single Combat (REAL Oracle text, SYNTHETIC stand-in permanents), read through the grammar only and played through applyAction with two and three opponents.
// Pins: CR 608.2d and CR 101.4 (each player chooses as the spell resolves, in turn order from the active player, knowing the earlier choices, and nothing is sacrificed
// until the last has chosen), CR 701.21a (sacrifice), CR 101.2 and 611.2a ("can't" lasts for the time the spell says), CR 500.1 and 514.1 (the end of the controller's next turn).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FLASH_BEAR = parsed('SYNTHETIC Flash Bear', 'Creature — Bear', 'Flash', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const JACE = parsed('SYNTHETIC Walker', 'Legendary Planeswalker — Jace', '', {
  manaCost: '{2}',
  loyalty: '3',
});
const GEM = parsed('SYNTHETIC Gem', 'Artifact', '', { manaCost: '{1}' });
const FLASH_GEM = parsed('SYNTHETIC Flash Spell', 'Instant', 'You gain 1 life.', {
  manaCost: '{1}',
});
const SINGLE = parsed(
  'Single Combat',
  'Sorcery',
  "Each player chooses a creature or planeswalker they control, then sacrifices the rest. Players can't cast creature or planeswalker spells until the end of your next turn.",
  { manaCost: '{3}{W}{W}' },
);

const start = (seats: 2 | 3 | 4) => {
  const b = scenario({ seats })
    .define(SINGLE)
    .define(BEAR)
    .define(FLASH_BEAR)
    .define(JACE)
    .define(GEM)
    .define(FLASH_GEM);
  b.seat(0)
    .hand(SINGLE.name)
    .battlefield('Plains', { count: 5 })
    .battlefield(BEAR.name, { label: 'a1' })
    .battlefield(BEAR.name, { label: 'a2' })
    .battlefield(JACE.name, { label: 'a3' })
    .battlefield(GEM.name, { label: 'a-gem' })
    .library(...FILLER);
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat)
      .hand(FLASH_BEAR.name)
      .hand(FLASH_GEM.name)
      .battlefield('Island', { count: 4 })
      .battlefield(BEAR.name, { label: `s${seat}a` })
      .battlefield(BEAR.name, { label: `s${seat}b` })
      .battlefield(GEM.name, { label: `s${seat}-gem` })
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

const cast = (g: ReturnType<typeof start>) => {
  g.act(0).cast(SINGLE.name).pay();
  g.passAll();
};

describe('Single Combat: "Each player chooses a creature or planeswalker they control, then sacrifices the rest."', () => {
  test('the active player chooses first, then each other player in turn order, and nothing is sacrificed until the last has chosen (CR 101.4)', () => {
    const g = start(3);
    cast(g);
    const first = g.state.pending;
    if (first?.kind !== 'choosePermanent')
      throw new Error(`expected choosePermanent, got ${first?.kind}`);
    expect(first.seat).toBe(0);
    // A creature or a planeswalker only: the artifact is not offered.
    expect(first.legal).toHaveLength(3);
    g.act(0).choosePermanents('a3');
    // Nothing is sacrificed yet.
    expect(g.find({ name: BEAR.name, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    const second = g.state.pending;
    if (second?.kind !== 'choosePermanent')
      throw new Error(`expected choosePermanent, got ${second?.kind}`);
    expect(second.seat).toBe(1);
    g.act(1).choosePermanents('s1b');
    expect(g.find({ name: BEAR.name, zone: 'battlefield', seat: 1 })).toHaveLength(2);
    const third = g.state.pending;
    if (third?.kind !== 'choosePermanent')
      throw new Error(`expected choosePermanent, got ${third?.kind}`);
    expect(third.seat).toBe(2);
    g.act(2).choosePermanents('s2a');
    // Now every unchosen creature and planeswalker is sacrificed; artifacts stay.
    g.expect.zone(JACE.name, 'battlefield', { seat: 0 });
    expect(g.find({ name: BEAR.name, zone: 'battlefield', seat: 0 })).toHaveLength(0);
    expect(g.find({ name: BEAR.name, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: BEAR.name, zone: 'battlefield', seat: 2 })).toHaveLength(1);
    g.expect.zone(GEM.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(GEM.name, 'battlefield', { seat: 1, count: 1 });
    g.expect.zone(GEM.name, 'battlefield', { seat: 2, count: 1 });
    g.expect.invariants();
  });

  test('a player who controls exactly one creature or planeswalker keeps it and chooses nothing', () => {
    const g = scenario({ seats: 2 }).define(SINGLE).define(BEAR);
    g.seat(0)
      .hand(SINGLE.name)
      .battlefield('Plains', { count: 5 })
      .battlefield(BEAR.name)
      .library(...FILLER);
    g.seat(1)
      .battlefield(BEAR.name)
      .library(...FILLER);
    const solo = g.at('precombatMain', { active: 0, turn: 3 }).build();
    cast(solo);
    expect(solo.state.pending?.kind).toBe('priority');
    expect(solo.find({ name: BEAR.name, zone: 'battlefield' })).toHaveLength(2);
  });

  test('a player with no creature or planeswalker sacrifices nothing and is not asked', () => {
    const g = scenario({ seats: 3 }).define(SINGLE).define(BEAR).define(GEM);
    g.seat(0)
      .hand(SINGLE.name)
      .battlefield('Plains', { count: 5 })
      .battlefield(BEAR.name, { label: 'a1' })
      .battlefield(BEAR.name)
      .library(...FILLER);
    g.seat(1)
      .battlefield(GEM.name)
      .library(...FILLER);
    g.seat(2)
      .battlefield(BEAR.name, { label: 's2a' })
      .battlefield(BEAR.name)
      .library(...FILLER);
    const game = g.at('precombatMain', { active: 0, turn: 3 }).build();
    cast(game);
    game.act(0).choosePermanents('a1');
    // Seat 1 has nothing to choose: the next decision is seat 2's.
    expect(game.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 2 });
    game.act(2).choosePermanents('s2a');
    expect(game.state.pending?.kind).toBe('priority');
    game.expect.zone(GEM.name, 'battlefield', { seat: 1 });
  });
});

describe('Single Combat: "Players can\'t cast creature or planeswalker spells until the end of your next turn."', () => {
  const resolved = (seats: 2 | 3 | 4) => {
    const g = start(seats);
    cast(g);
    g.act(0).choosePermanents('a3');
    for (let seat = 1; seat < seats; seat += 1) g.act(seat).choosePermanents(`s${seat}a`);
    return g;
  };

  test('an opponent cannot cast a creature spell in the turn that follows, but can cast a noncreature spell', () => {
    const g = resolved(3);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(() => g.act(1).cast(FLASH_BEAR.name).pay()).toThrow();
    expect(() => g.act(2).cast(FLASH_BEAR.name).pay()).toThrow();
    g.act(1).cast(FLASH_GEM.name).pay();
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(41);
  });

  test('the controller is stopped as well ("players", CR 101.2)', () => {
    const g = scenario({ seats: 2 }).define(SINGLE).define(FLASH_BEAR);
    g.seat(0)
      .hand(SINGLE.name)
      .hand(FLASH_BEAR.name)
      .battlefield('Plains', { count: 7 })
      .battlefield(BEAR.name)
      .library(...FILLER);
    g.seat(1).library(...FILLER);
    const game = g.at('precombatMain', { active: 0, turn: 3 }).define(BEAR).build();
    game.act(0).cast(SINGLE.name).pay();
    game.passAll();
    expect(() => game.act(0).cast(FLASH_BEAR.name).pay()).toThrow();
  });

  test('it lasts through the whole next turn of the controller and ends with it (CR 514.1)', () => {
    const g = resolved(2);
    // Opponent's turn.
    g.advanceTo('upkeep', { turn: 'next' });
    expect(() => g.act(1).cast(FLASH_BEAR.name).pay()).toThrow();
    // The controller's next turn begins: still locked.
    g.advanceTo('end', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    expect(() => g.act(1).cast(FLASH_BEAR.name).pay()).toThrow();
    // After its cleanup step the effect is over.
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(1).cast(FLASH_BEAR.name).pay();
    g.passAll();
    g.expect.zone(FLASH_BEAR.name, 'battlefield', { seat: 1 });
  });
});
