// Planar Portal deck, dice group: Danse Macabre read from its real Oracle text and run by the engine, at two and three seats.
// "Each player sacrifices a nontoken creature of their choice. Roll a d20 and add the toughness of the creature you sacrificed this way.
// 1—14 | Return a creature card put into a graveyard this way to the battlefield under your control.
// 15+ | Return up to two creature cards put into graveyards this way to the battlefield under your control."
// Pins: CR 701.21a (each player sacrifices, all before the roll), CR 706.2 (the result is the natural result plus the toughness, read from last-known information, CR 113.7a, and only the
// toughness of the creature the controller sacrificed), CR 706.3a (the row of the table that holds the result), CR 400.7j and 608.2c ("put into a graveyard this way": the cards the
// sacrifices put there, whoever's they are), CR 110.2a (they enter under the controller's control).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPELL = real('Danse Macabre');
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const MINE = 'Grizzly Bears'; // toughness 2
const THEIRS = 'Serra Angel'; // toughness 4, so a sacrifice by the opponent would add 4, not 2
const THIRD = 'Llanowar Elves'; // toughness 1

/** The creature cards as they lie in the graveyard of their owner, for the choice of the cards to return. */
const mineCard = { name: MINE, seat: 0 };
const theirsCard = { name: THEIRS, seat: 1 };
const thirdCard = { name: THIRD, seat: 2 };

/** Seat 0 holds the spell and five Swamps and has `MINE`; seat 1 has `THEIRS`; with three seats, seat 2 has `THIRD`. `mine` leaves out seat 0's creature. */
function board(seed: number, options: { seats?: 2 | 3; mine?: boolean } = {}): ScenarioGame {
  const seats = options.seats ?? 2;
  const b = scenario({ seats }).seed(seed).define(SPELL);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .hand(SPELL.name)
    .battlefield('Swamp', { count: 5 });
  if (options.mine !== false) b.seat(0).battlefield(MINE);
  b.seat(1)
    .library(...Array.from({ length: 5 }, () => 'Plains'))
    .battlefield(THEIRS);
  if (seats === 3) {
    b.seat(2)
      .library(...Array.from({ length: 5 }, () => 'Forest'))
      .battlefield(THIRD);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The d20 result the generator gives as it stands. */
const natural = (g: ScenarioGame): number => (nextInt(g.state.rng, 20)[0] ?? -1) + 1;

/** The first seed whose total (the natural result plus `add`) satisfies `want`. */
function seedWhere(add: number, want: (total: number) => boolean): number {
  const seed = SEEDS.find((s) => want(natural(board(s)) + add));
  if (seed === undefined) throw new Error('no seed gives that total');
  return seed;
}

/** Casts the spell and lets it resolve up to its first question (the cards to return), or to its end. */
function cast(g: ScenarioGame): void {
  g.act(0).cast(SPELL.name, { pay: true });
  g.passAll();
}

describe('Danse Macabre', () => {
  test('every player sacrifices a creature and the d20 is rolled after, adding only the toughness of the controller creature (CR 701.21a, 706.2)', () => {
    const seed = seedWhere(2, (t) => t <= 14);
    const g = board(seed);
    const roll = natural(g);
    cast(g);
    g.expect.noObject(MINE, { zone: 'battlefield' });
    g.expect.noObject(THEIRS, { zone: 'battlefield' });
    expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
      { kind: 'dieRolled', seat: 0, sides: 20, result: roll, modifier: 2 },
    ]);
  });

  test('1 to 14: the controller returns one creature card put into a graveyard this way, an opponent card included, under their control (CR 110.2a, 400.7j)', () => {
    const seed = seedWhere(2, (t) => t <= 14);
    const g = board(seed);
    cast(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(theirsCard);
    g.expect.zone(THEIRS, 'battlefield', { seat: 0 });
    g.expect.zone(MINE, 'graveyard', { seat: 0 });
    g.expect.noObject(THEIRS, { zone: 'graveyard' });
  });

  test('15 or more: the controller returns up to two of those cards, one, two or none (CR 706.3a, 608.2d)', () => {
    const seed = seedWhere(2, (t) => t >= 15);
    const both = board(seed);
    cast(both);
    both.act(0).chooseCards(mineCard, theirsCard);
    both.expect.zone(MINE, 'battlefield', { seat: 0 });
    both.expect.zone(THEIRS, 'battlefield', { seat: 0 });

    const none = board(seed);
    cast(none);
    none.act(0).chooseCards();
    none.expect.noObject(MINE, { zone: 'battlefield' });
    none.expect.noObject(THEIRS, { zone: 'battlefield' });
  });

  test('a total of 14 and a total of 15 fall in different rows (the boundary of the table)', () => {
    // With a toughness of 2 the natural results 12 and 13 give 14 and 15.
    const at = (target: number): number => {
      const seed = SEEDS.find((s) => natural(board(s)) + 2 === target);
      if (seed === undefined) throw new Error(`no seed gives ${target}`);
      return seed;
    };
    const low = board(at(14));
    cast(low);
    expect(() => low.act(0).chooseCards(mineCard, theirsCard)).toThrow();
    const high = board(at(15));
    cast(high);
    expect(() => high.act(0).chooseCards(mineCard, theirsCard)).not.toThrow();
  });

  test('a controller who has no creature to sacrifice adds nothing, whatever the others sacrificed (ruling 2021-07-23)', () => {
    // A natural result of 1 to 14 with nothing added: the one card put into a graveyard is the only candidate, so it returns at once.
    const seed = SEEDS.find((s) => natural(board(s, { mine: false })) <= 14) ?? 1;
    const g = board(seed, { mine: false });
    const roll = natural(g);
    cast(g);
    expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
      { kind: 'dieRolled', seat: 0, sides: 20, result: roll },
    ]);
    expect(g.events.some((e) => e.kind === 'dieRolled' && e.modifier !== undefined)).toBe(false);
    g.expect.zone(THEIRS, 'battlefield', { seat: 0 });
  });

  test('at three seats every player sacrifices, and the cards of both opponents can be returned (CR 101.4)', () => {
    const seed = seedWhere(2, (t) => t >= 15);
    const g = board(seed, { seats: 3 });
    cast(g);
    g.expect.noObject(THEIRS, { zone: 'battlefield' });
    g.expect.noObject(THIRD, { zone: 'battlefield' });
    g.act(0).chooseCards(theirsCard, thirdCard);
    g.expect.zone(THEIRS, 'battlefield', { seat: 0 });
    g.expect.zone(THIRD, 'battlefield', { seat: 0 });
  });
});
