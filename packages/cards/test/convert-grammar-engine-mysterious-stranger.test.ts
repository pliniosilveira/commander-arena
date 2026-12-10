// Mysterious Stranger (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played through
// the engine with three and four seats. Pins: CR 115.1 and 601.2c (one target in each graveyard that has an instant or sorcery card, chosen as the ability goes on the stack), CR 404.1
// (a card is in its owner's graveyard), CR 608.2d (the pick among the exiled cards is the game's, random, from the seeded generator), CR 707.12 and 608.2g (the copy is cast for free
// as the ability resolves).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
const stranger = real('Mysterious Stranger');
const FILLER = Array.from({ length: 10 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const MURDER = 'Murder';
const DIVINATION = 'Divination';
const BEARS = 'Grizzly Bears';

interface Graveyards {
  readonly [seat: number]: readonly string[];
}

/** Seat 0 can cast the Stranger; `graveyards` says what each seat has in its graveyard. */
function game(seed: number, seats: 3 | 4, graveyards: Graveyards) {
  const b = scenario({ seats }).seed(seed).define(stranger);
  b.seat(0)
    .library(...FILLER)
    .hand(stranger.name)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .graveyard(...(graveyards[0] ?? []));
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat)
      .library(...FILLER)
      .graveyard(...(graveyards[seat] ?? []));
  }
  return b.at('precombatMain', { active: 0 }).build();
}
type Game = ReturnType<typeof game>;

const inGraveyard = (g: Game, name: string, seat: number) =>
  g.find({ name, zone: 'graveyard', seat }).length;
const inExile = (g: Game, name: string, seat: number) =>
  g.find({ name, zone: 'exile', seat }).length;

test('the card is valid', () => expect(validateCard(stranger)).toEqual([]));

describe.each([3, 4] as const)('%i seats', (seats) => {
  test('a target in each graveyard that has an instant or sorcery card, and none in the others', () => {
    const g = game(1, seats, { 0: [BOLT], 1: [BEARS], 2: [DIVINATION, MURDER] });
    g.act(0).cast(stranger.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    // Seat 0 and seat 2 have a legal card; seat 1's graveyard has only a creature: two targets, one for each.
    g.act(0).chooseTargets(
      { name: BOLT, zone: 'graveyard', seat: 0 },
      { name: MURDER, zone: 'graveyard', seat: 2 },
    );
    g.passAll();
    expect(inExile(g, BOLT, 0)).toBe(1);
    expect(inExile(g, MURDER, 2)).toBe(1);
    expect(inGraveyard(g, DIVINATION, 2)).toBe(1);
    expect(inGraveyard(g, BEARS, 1)).toBe(1);
    g.expect.invariants();
  });

  test('two targets in one graveyard are refused: one for each graveyard', () => {
    const g = game(1, seats, { 0: [BOLT, MURDER], 1: [DIVINATION] });
    g.act(0).cast(stranger.name, { pay: true });
    g.passAll();
    expect(() =>
      g
        .act(0)
        .chooseTargets(
          { name: BOLT, zone: 'graveyard', seat: 0 },
          { name: MURDER, zone: 'graveyard', seat: 0 },
        ),
    ).toThrow();
  });
});

describe('with two cards exiled, one is copied at random and may be cast for free', () => {
  test('exactly one of the two copies is offered, and over several seeds both get picked', () => {
    const picked = new Set<string>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = game(seed, 3, { 0: [BOLT], 1: [DIVINATION] });
      g.act(0).cast(stranger.name, { pay: true });
      g.passAll();
      // Each graveyard has one legal card, so the targets are chosen as the ability goes on the stack.
      g.passAll();
      // Both cards are exiled; the pending question is about the one copy the game picked.
      // The two cards and one copy, made in exile, of the card the game picked.
      expect(inExile(g, BOLT, 0)).toBeGreaterThanOrEqual(1);
      expect(inExile(g, DIVINATION, 1)).toBeGreaterThanOrEqual(1);
      expect(inExile(g, BOLT, 0) + inExile(g, DIVINATION, 0) + inExile(g, DIVINATION, 1)).toBe(3);
      const d = g.state.pending;
      expect(d, `seed ${seed}`).not.toBeNull();
      if (d?.kind !== 'chooseCards') throw new Error('not the free cast of the copy');
      // The one copy offered: its card is the exiled card the game picked.
      expect(d.legal).toHaveLength(1);
      const offered = d.legal[0];
      picked.add(
        g.find({ name: BOLT, zone: 'exile' }).some((o) => o.id === offered) ? BOLT : DIVINATION,
      );
    }
    expect([...picked].sort()).toEqual([BOLT, DIVINATION].sort());
  });

  test('a single exiled card is not copied', () => {
    const g = game(1, 3, { 0: [BOLT] });
    g.act(0).cast(stranger.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(inExile(g, BOLT, 0)).toBe(1);
    // Nothing pending but priority: no copy was offered.
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(0);
  });
});
