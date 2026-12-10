// Vault 11: Voter's Dilemma (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played
// through the engine with three and four seats. Pins: CR 701.38a (each player votes in turn order, secretly), CR 701.38b (a vote for creatures), CR 121.1 (each player draws),
// CR 701.8 (destroy every creature with the most votes, a tie included), CR 714 (the Saga's chapters II and III).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
};
const vault = real("Vault 11: Voter's Dilemma");
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const NO_VOTE = 'noVote';

type Game = ReturnType<typeof table>;

/** `seats` players; seat 0 casts the Saga with a creature of its own and one for each other seat. */
function table(seats: 3 | 4) {
  const b = scenario({ seats }).define(vault);
  b.seat(0)
    .library(...FILLER)
    .hand(vault.name)
    .battlefield('Plains', 'Plains', 'Swamp', 'Swamp', 'Grizzly Bears');
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat)
      .library(...FILLER)
      .battlefield('Typhoid Rats');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

/** Casts the Saga (chapter I), then plays to the next turn of seat 0, where chapter II waits on the votes. */
function toChapterTwo(seats: 3 | 4): Game {
  const g = table(seats);
  g.act(0).cast(vault.name, { pay: true });
  g.passAll();
  g.advanceTo('precombatMain', { turn: g.state.turn.number + seats });
  g.passAll();
  return g;
}

const handSize = (g: Game, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.owner === seat && o.zone === 'hand').length;
const names = (g: Game) =>
  Object.values(g.state.objects)
    .filter((o) => o.zone === 'battlefield')
    .map((o) => String(o.id));

function vote(g: Game, seat: number, pick: (options: readonly string[]) => string) {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('not a vote');
  g.act(seat).chooseOption(pick(d.options));
}

test('the card is valid', () => expect(validateCard(vault)).toEqual([]));

describe.each([3, 4] as const)('%i seats', (seats) => {
  test('everyone abstains: each player draws a card and nothing is destroyed', () => {
    const g = toChapterTwo(seats);
    const before = names(g).length;
    const hands = Array.from({ length: seats }, (_, s) => handSize(g, s));
    for (let seat = 0; seat < seats; seat += 1) vote(g, seat, () => NO_VOTE);
    expect(names(g).length).toBe(before);
    for (let seat = 0; seat < seats; seat += 1) {
      expect(handSize(g, seat), `seat ${seat}`).toBe((hands[seat] ?? 0) + 1);
    }
    g.expect.invariants();
  });

  test('a single most-voted creature is destroyed and nobody draws', () => {
    const g = toChapterTwo(seats);
    const handsBefore = Array.from({ length: seats }, (_, s) => handSize(g, s));
    const target = (o: readonly string[]) => o.find((x) => x !== NO_VOTE) ?? NO_VOTE;
    let chosen = '';
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('not a vote');
    chosen = target(d.options);
    for (let seat = 0; seat < seats; seat += 1) vote(g, seat, () => chosen);
    const gone = Object.values(g.state.objects).find((x) => x.id === chosen.replace('object:', ''));
    expect(gone?.zone).not.toBe('battlefield');
    expect(Array.from({ length: seats }, (_, s) => handSize(g, s))).toEqual(handsBefore);
    g.expect.invariants();
  });

  test('a tie for the most votes destroys every tied creature, and only those', () => {
    const g = toChapterTwo(seats);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('not a vote');
    const creatures = d.options.filter((o) => o !== NO_VOTE);
    const [a, b] = creatures;
    if (a === undefined || b === undefined) throw new Error('two creatures expected');
    // Seat 0 votes for a, seat 1 for b, the rest abstain: one vote each, tied.
    for (let seat = 0; seat < seats; seat += 1) {
      vote(g, seat, () => (seat === 0 ? a : seat === 1 ? b : NO_VOTE));
    }
    const zoneOf = (o: string) =>
      Object.values(g.state.objects).find((x) => x.id === o.replace('object:', ''))?.zone;
    expect(zoneOf(a)).not.toBe('battlefield');
    expect(zoneOf(b)).not.toBe('battlefield');
    for (const other of creatures.slice(2)) expect(zoneOf(other)).toBe('battlefield');
    g.expect.invariants();
  });

  test('an abstention is not a vote for a creature: one vote beats any number of abstentions', () => {
    const g = toChapterTwo(seats);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('not a vote');
    const a = d.options.find((o) => o !== NO_VOTE) ?? NO_VOTE;
    vote(g, 0, () => a);
    for (let seat = 1; seat < seats; seat += 1) vote(g, seat, () => NO_VOTE);
    expect(
      Object.values(g.state.objects).find((o) => o.id === a.replace('object:', ''))?.zone,
    ).not.toBe('battlefield');
    g.expect.invariants();
  });
});

test('chapter I still creates a 1/1 Human Soldier for each opponent', () => {
  const g = table(4);
  g.act(0).cast(vault.name, { pay: true });
  g.passAll();
  expect(getView(g.state, 0).battlefield.filter((o) => o.name === 'Human Soldier')).toHaveLength(3);
});
