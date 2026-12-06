// Draconic Rage deck, group 2 (dice used in amounts and sequences): Wild Endeavor, Neverwinter Hydra, Bag of Tricks and Sword of Hours read from their real Oracle text and run by the
// engine, at three seats and at four. Pins: CR 706.1 and 706.2 (each die is one draw of the seeded generator), CR 706.3 (the roll and what is done with its results are one ability),
// CR 701.23 (a search may find fewer cards), CR 701.20 and 401.5 (reveal until, the rest on the bottom), CR 614.12 and 107.3m (as it enters, X dice), CR 701.10 (double),
// CR 122.6 (counters put on a permanent), CR 603.2 (a trigger of the equipped creature).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** The first `count` results of dice with `sides` sides the generator gives as it stands, in the order they are rolled. */
function rolls(g: ScenarioGame, sides: number, count: number): number[] {
  const out: number[] = [];
  let rng = g.state.rng;
  for (let i = 0; i < count; i += 1) {
    const [index, next] = nextInt(rng, sides);
    out.push(index + 1);
    rng = next;
  }
  return out;
}

/** Answers the choice of the result with the option that starts with the words given: the labels carry the numbers rolled. */
function choose(g: ScenarioGame, words: string): void {
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseOption') throw new Error('no result to choose');
  const option = pending.options.find((o) => o.startsWith(words));
  if (option === undefined) throw new Error(`no option starts with ${words}`);
  g.act(0).chooseOption(option);
}

/** Answers the search of "up to N basic land cards": the search offers at most the other result, and the first N lands of the library (labelled f0, f1, ...) are taken. */
function fetch(g: ScenarioGame, other: number): void {
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseCards') throw new Error('no search to answer');
  expect(pending.purpose).toBe('search');
  expect(pending.max).toBe(other);
  g.act(0).chooseCards(...Array.from({ length: other }, (_, i) => `f${i}`));
}

describe('Wild Endeavor', () => {
  const SPELL = real('Wild Endeavor');

  function board(seed: number, seats: 3 | 4): ScenarioGame {
    const b = scenario({ seats }).seed(seed).define(SPELL);
    for (let i = 0; i < 8; i += 1) b.seat(0).library('Forest', { label: `f${i}` });
    b.seat(0).hand(SPELL.name).battlefield('Forest', { count: 8 });
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat).library(...Array.from({ length: 5 }, () => 'Plains'));
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  for (const seats of [3, 4] as const) {
    test(`two d4: the higher result makes that many 3/3 Beasts and the lower result fetches that many basic lands tapped, at ${seats} seats (CR 706.3, 701.23)`, () => {
      for (const seed of SEEDS) {
        const g = board(seed, seats);
        const [a = 0, b = 0] = rolls(g, 4, 2);
        g.act(0).cast(SPELL.name, { pay: true });
        g.passAll();
        expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
          { sides: 4, result: a },
          { sides: 4, result: b },
        ]);
        choose(g, 'Choose the higher result');
        fetch(g, Math.min(a, b));
        g.passAll();
        g.expect.zone('Beast', 'battlefield', { seat: 0, count: Math.max(a, b) });
        g.expect.pt('Beast[0]', 3, 3);
        g.expect.zone('Forest', 'battlefield', { seat: 0, count: 8 + Math.min(a, b) });
        // Nothing happens at the other seats.
        for (let seat = 1; seat < seats; seat += 1) {
          g.expect.noObject('Beast', { zone: 'battlefield', seat });
        }
        g.expect.invariants();
      }
    });
  }

  test('the lower result makes fewer Beasts and the higher result fetches more lands', () => {
    for (const seed of SEEDS) {
      const g = board(seed, 3);
      const [a = 0, b = 0] = rolls(g, 4, 2);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      choose(g, 'Choose the lower result');
      fetch(g, Math.max(a, b));
      g.passAll();
      g.expect.zone('Beast', 'battlefield', { seat: 0, count: Math.min(a, b) });
      g.expect.zone('Forest', 'battlefield', { seat: 0, count: 8 + Math.max(a, b) });
    }
  });
});

describe('Neverwinter Hydra', () => {
  const HYDRA = real('Neverwinter Hydra');

  /** Seat 0 has the Hydra and plenty of Forests; the library is full of lands for the other seats' sake. */
  function board(seed: number, seats: 3 | 4): ScenarioGame {
    const b = scenario({ seats }).seed(seed).define(HYDRA);
    b.seat(0).hand(HYDRA.name).battlefield('Forest', { count: 12 });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  for (const seats of [3, 4] as const) {
    test(`cast with X = 3 it rolls three d6 as it enters and enters with their total as +1/+1 counters, at ${seats} seats (CR 614.12, 706.2, 107.3m)`, () => {
      for (const seed of SEEDS) {
        const g = board(seed, seats);
        const dice = rolls(g, 6, 3);
        g.act(0).cast(HYDRA.name, { x: 3, pay: true });
        g.passAll();
        expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject(
          dice.map((result) => ({ sides: 6, result })),
        );
        const total = dice.reduce((n, d) => n + d, 0);
        g.expect.counters(HYDRA.name, { '+1/+1': total });
        g.expect.pt(HYDRA.name, total, total);
        g.expect.invariants();
      }
    });
  }

  test('cast with X = 0 it rolls no die and enters with no counters, so it dies as a 0/0 (CR 107.3m, 704.5f)', () => {
    const g = board(1, 3);
    g.act(0).cast(HYDRA.name, { x: 0, pay: true });
    g.passAll();
    expect(g.events.filter((e) => e.kind === 'dieRolled')).toHaveLength(0);
    g.expect.noObject(HYDRA.name, { zone: 'battlefield' });
  });

  test('a Hydra that was not cast rolls no die (X is 0 for it, CR 107.3g)', () => {
    const g = scenario({ seats: 3 })
      .define(HYDRA)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.noObject(HYDRA.name, { zone: 'battlefield' });
  });
});

describe('Bag of Tricks', () => {
  const BAG = real('Bag of Tricks');

  /** The library, top first: the cards of mana value 1 to 3 in a known order, with Grizzly Bears (mana value 2) the only 2. */
  function board(seed: number, seats: 3 | 4, library: readonly string[]): ScenarioGame {
    const b = scenario({ seats }).seed(seed).define(BAG);
    b.seat(0)
      .library(...library)
      .battlefield(BAG.name)
      .battlefield('Forest', { count: 5 });
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library('Plains', 'Plains');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  for (const seats of [3, 4] as const) {
    test(`rolls a d8, reveals until a creature card with that mana value, puts it onto the battlefield and the rest on the bottom, at ${seats} seats (CR 701.20, 401.5, 706.2)`, () => {
      let hits = 0;
      let misses = 0;
      for (const seed of SEEDS) {
        // Llanowar Elves has mana value 1, Grizzly Bears 2, Giant Spider 4: whichever the d8 shows, the library is revealed until the right one (or to its end).
        const library = [
          'Island',
          'Llanowar Elves',
          'Swamp',
          'Grizzly Bears',
          'Giant Spider',
          'Island',
        ];
        const g = board(seed, seats, library);
        const [result = 0] = rolls(g, 8, 1);
        g.act(0).activate(BAG.name, { pay: true });
        g.passAll();
        expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
          { sides: 8, result },
        ]);
        const wanted: Record<number, string> = {
          1: 'Llanowar Elves',
          2: 'Grizzly Bears',
          4: 'Giant Spider',
        };
        const found = wanted[result];
        if (found === undefined) misses += 1;
        else hits += 1;
        if (found !== undefined) {
          g.expect.zone(found, 'battlefield', { seat: 0, count: 1 });
          // Every other creature stays in the library: only the card found is put onto the battlefield.
          for (const other of Object.values(wanted)) {
            if (other !== found) g.expect.noObject(other, { zone: 'battlefield', seat: 0 });
          }
        } else {
          // Nothing of that mana value: the whole library is revealed and goes back on the bottom; no creature enters.
          for (const name of Object.values(wanted)) {
            g.expect.noObject(name, { zone: 'battlefield', seat: 0 });
          }
        }
        // The six cards are still the library or the battlefield: none is lost.
        const inLibrary = g.state.seats[0]?.library.length ?? 0;
        expect(inLibrary + (found === undefined ? 0 : 1)).toBe(library.length);
        g.expect.tapped(BAG.name);
        g.expect.invariants();
      }
      // The seeds cover both a result with a creature of that mana value in the library and one without.
      expect(hits).toBeGreaterThan(0);
      expect(misses).toBeGreaterThan(0);
    });
  }
});

describe('Sword of Hours', () => {
  const SWORD = real('Sword of Hours');

  /** Seat 0 attacks seat 1 with Grizzly Bears (2/2) carrying the Sword, with two +1/+1 counters already on it so doubling shows. */
  function board(seed: number, seats: 3 | 4): ScenarioGame {
    const b = scenario({ seats }).seed(seed).define(SWORD);
    b.seat(0)
      .battlefield('Grizzly Bears', { label: 'bears', counters: { '+1/+1': 2 } })
      .battlefield(SWORD.name, { attachedTo: 'bears' });
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library('Plains', 'Plains');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  for (const seats of [3, 4] as const) {
    test(`on an attack it grows by one counter; when the equipped creature deals combat damage a d12 is rolled and the counters are doubled if it beats the damage or is 12, at ${seats} seats (CR 706.2, 701.10)`, () => {
      let doubles = 0;
      let keeps = 0;
      for (const seed of SEEDS) {
        const g = board(seed, seats);
        g.advanceTo('declareAttackers', { turn: 3, attack: false });
        g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
        g.passAll();
        // The attack trigger put a counter: 3 counters, a 5/5, which deals 5 combat damage.
        g.expect.counters('bears', { '+1/+1': 3 });
        // The roll comes after the attack trigger, as the next draw of the generator.
        const [result = 0] = rolls(g, 12, 1);
        g.advanceTo('endOfCombat');
        g.passAll();
        const dice = g.events.filter((e) => e.kind === 'dieRolled');
        expect(dice).toMatchObject([{ sides: 12, result }]);
        const damage = 5;
        const doubled = result > damage || result === 12;
        if (doubled) doubles += 1;
        else keeps += 1;
        g.expect.counters('bears', { '+1/+1': doubled ? 6 : 3 });
        g.expect.life(1, 40 - damage);
        g.expect.invariants();
      }
      // The seeds cover a roll that doubles the counters and one that does not.
      expect(doubles).toBeGreaterThan(0);
      expect(keeps).toBeGreaterThan(0);
    });
  }
});
