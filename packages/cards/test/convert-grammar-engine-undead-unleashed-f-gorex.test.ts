// The Undead Unleashed deck, groups 13 and 14: the REAL card of the owner's golden corpus (real Oracle text, `fixtures/corpus/golden.jsonl`) read through the grammar only, defined in an
// engine scenario and played through applyAction: Gorex, the Tombshell ("As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard. This spell
// costs {2} less to cast for each card exiled this way. Deathtouch. Whenever Gorex attacks or dies, choose a card at random exiled with Gorex and put that card into its owner's hand."),
// with two and with three seats. The creature cards in the graveyards and the removal spell are real engine fixtures.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Gorex, the Tombshell');
if (golden === undefined) throw new Error('Gorex, the Tombshell is not in the golden corpus');
const GOREX = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = GOREX.definition.name;

describe('Gorex read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(GOREX.support.status).toBe('supported');
    expect(GOREX.support.unparsed).toEqual([]);
    expect(GOREX.support.reasons).toEqual([]);
    expect(validateCard(GOREX.definition)).toEqual([]);
  });
});

const CREATURES = ['Grizzly Bears', 'Llanowar Elves', 'Serra Angel'];

/** Seat 0 holds Gorex and Murder and has the lands; its graveyard is the creature cards, the others hold cards of their own. */
function cast(seats: 2 | 3, exile: readonly string[], seed = 1): ScenarioGame {
  let b = scenario({ seats }).seed(seed).define(GOREX.definition).seat(0).hand(NAME).hand('Murder');
  for (let i = 0; i < 11; i++) b = b.battlefield('Swamp');
  for (const [i, name] of CREATURES.entries()) b = b.graveyard(name, { label: 'abc'[i] ?? 'z' });
  b = b.seat(1).graveyard('Giant Spider', { label: 'x1' });
  if (seats === 3) b = b.seat(2).graveyard('Serra Angel', { label: 'y1' });
  // Libraries deep enough that nobody draws from an empty one while the turns are walked.
  for (let seat = 0; seat < seats; seat++) {
    b = b.seat(seat as 0 | 1 | 2);
    for (let i = 0; i < 6; i++) b = b.library('Swamp');
  }
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(NAME);
  if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(...exile);
  g.act(0).payAuto();
  g.passAll();
  return g;
}

const nameOf = (g: ScenarioGame, id: `o${number}`): string => {
  const obj = g.state.objects[id];
  const card = obj?.card == null ? undefined : g.state.cards[obj.card];
  return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
};
const handNames = (g: ScenarioGame, seat: number): string[] =>
  (g.state.seats[seat]?.hand ?? []).map((id) => nameOf(g, id));
const exiledNames = (g: ScenarioGame): string[] => g.state.exile.map((id) => nameOf(g, id));

/** Walk to the next turn of seat 0, where Gorex no longer is summoning sick. */
function toSeatZeroTurn(g: ScenarioGame, seats: number): void {
  g.advanceTo('precombatMain', { turn: 1 + seats });
}

describe('Gorex played in a game', () => {
  test.each([2, 3] as const)(
    '%i seats: exiling two creature cards takes {4} off and links them to Gorex',
    (seats) => {
      const g = cast(seats, ['a', 'c']);
      g.expect.zone(NAME, 'battlefield', { seat: 0 });
      expect(exiledNames(g).sort()).toEqual(['Grizzly Bears', 'Serra Angel']);
      // {6}{B}{B} less {4} is {2}{B}{B}: four of the six Swamps were tapped.
      const tapped = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped === true);
      expect(tapped.length).toBe(4);
      g.expect.invariants();
    },
  );

  test.each([2, 3] as const)(
    '%i seats: when Gorex attacks, one of the cards it exiled goes to its owner’s hand, at random',
    (seats) => {
      const g = cast(seats, ['a', 'b', 'c']);
      toSeatZeroTurn(g, seats);
      g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }], until: 'endOfCombat' });
      const back = handNames(g, 0).filter((n) => CREATURES.includes(n));
      expect(back.length).toBe(1);
      expect(exiledNames(g).length).toBe(2);
      expect([...back, ...exiledNames(g)].sort()).toEqual([...CREATURES].sort());
      g.expect.invariants();
    },
  );

  test.each([2, 3] as const)(
    '%i seats: when Gorex dies, it reads the cards it exiled and returns one',
    (seats) => {
      const g = cast(seats, ['a', 'b']);
      g.act(0).cast('Murder', { targets: [NAME] });
      g.act(0).payAuto();
      g.passAll();
      g.expect.zone(NAME, 'graveyard', { seat: 0 });
      const back = handNames(g, 0).filter((n) => ['Grizzly Bears', 'Llanowar Elves'].includes(n));
      expect(back.length).toBe(1);
      expect(exiledNames(g).length).toBe(1);
      g.expect.invariants();
    },
  );

  test('cast with no card exiled, the trigger finds nothing and does nothing', () => {
    const g = cast(2, []);
    expect(exiledNames(g)).toEqual([]);
    g.act(0).cast('Murder', { targets: [NAME] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(handNames(g, 0).filter((n) => CREATURES.includes(n))).toEqual([]);
  });

  test('the card is picked by the seeded random numbers: the same seed, the same card, and other seeds, others', () => {
    const picked = (seed: number): string => {
      const g = cast(2, ['a', 'b', 'c'], seed);
      toSeatZeroTurn(g, 2);
      g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }], until: 'endOfCombat' });
      return handNames(g, 0).filter((n) => CREATURES.includes(n))[0] ?? 'none';
    };
    expect(picked(7)).toBe(picked(7));
    const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(picked));
    expect(seen.size).toBeGreaterThan(1);
    expect([...seen].every((n) => CREATURES.includes(n))).toBe(true);
  });
});
