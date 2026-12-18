// "Each player who controls the most lands" (Tectonic Hellion, Primal Genesis deck, issue 205, group 6), with the AST the parser lowers it to: `eachPlayerWithMost`, the players still in the
// game whose count equals the greatest count among the players still in the game. Pins: CR 102.1 (players), CR 101.4 (they act in APNAP order), a unique maximum names one player, a tie
// names each of the tied players, all equal names everyone, and a player who left the game neither counts nor is named (CR 800.4a), read as the effect resolves (CR 608.2c, Scryfall
// ruling of the card: the lands are counted when the ability resolves). A SYNTHETIC sorcery defined here and the real Island and Forest.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const MOST = 'SYNTHETIC Land Race';
const CREATURE_RACE = 'SYNTHETIC Creature Race';
const BEARS = 'Grizzly Bears';

const race = (name: string, stat: 'lands' | 'creatures') =>
  singleFaceCard({
    name,
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Each player who controls the most ... draws a card.',
    abilities: [],
    spell: {
      effect: {
        kind: 'forEachPlayer',
        players: { kind: 'eachPlayerWithMost', stat },
        runsAs: 'each',
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    },
  });
const landRace = race(MOST, 'lands');
const creatureRace = race(CREATURE_RACE, 'creatures');

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

/** Seat 0 casts the sorcery with one Island of its own besides the `lands` of every seat; `lands[i]` lands for seat i (seat 0 counts the Island it taps). */
function play(
  lands: readonly number[],
  options: { readonly spell?: string; readonly creatures?: readonly number[] } = {},
) {
  const spell = options.spell ?? MOST;
  let b = scenario({ seats: lands.length }).define(landRace).define(creatureRace);
  lands.forEach((n, seat) => {
    b = b.seat(seat).library(...LIBRARY);
    if (seat === 0) b = b.hand(spell);
    if (n > 0) b = b.battlefield('Island', { count: n });
    const c = options.creatures?.[seat] ?? 0;
    if (c > 0) b = b.battlefield(BEARS, { count: c });
  });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const hands = (g: ReturnType<typeof play>) => g.state.seats.map((s) => s.hand.length);

describe('eachPlayerWithMost', () => {
  test('the cards are valid', () => {
    expect(validateCard(landRace)).toEqual([]);
    expect(validateCard(creatureRace)).toEqual([]);
  });

  test('a unique maximum names that player alone (four seats)', () => {
    const g = play([3, 5, 2, 4]);
    g.act(0).cast(MOST, { pay: true });
    g.passAll();
    expect(hands(g)).toEqual([0, 1, 0, 0]);
    g.expect.invariants();
  });

  test('a tie names each of the tied players, and the controller of the spell when it is one of them', () => {
    const g = play([5, 5, 2, 4]);
    g.act(0).cast(MOST, { pay: true });
    g.passAll();
    expect(hands(g)).toEqual([1, 1, 0, 0]);
    const h = play([2, 5, 5, 3]);
    h.act(0).cast(MOST, { pay: true });
    h.passAll();
    expect(hands(h)).toEqual([0, 1, 1, 0]);
  });

  test('all equal names everyone', () => {
    const g = play([4, 4, 4]);
    g.act(0).cast(MOST, { pay: true });
    g.passAll();
    expect(hands(g)).toEqual([1, 1, 1]);
  });

  test('a player who conceded neither counts nor is named: the next greatest is the most (the counts are read as the spell resolves)', () => {
    const g = play([3, 2, 7, 4]);
    g.act(0).cast(MOST, { pay: true });
    while (g.deciding !== 2) g.pass();
    g.act(2).concede();
    g.passAll();
    g.expect.hasLost(2);
    expect([0, 1, 3].map((seat) => g.state.seats[seat]?.hand.length)).toEqual([0, 0, 1]);
  });

  test('creatures are counted the same way, the lands do not matter', () => {
    const g = play([9, 1, 1], { spell: CREATURE_RACE, creatures: [1, 3, 3] });
    g.act(0).cast(CREATURE_RACE, { pay: true });
    g.passAll();
    expect(hands(g)).toEqual([0, 1, 1]);
  });
});
