// Luck Bobblehead (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played through the
// engine at a table of three. Pins: CR 706.1 (the dice are rolled together, as many as the Bobbleheads the player controls), CR 706.2 (each die shows a result, from the seeded generator),
// CR 111.10 (a Treasure token, here entering tapped, CR 110.5b), CR 104.2b (the effect makes the controller win the game).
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
const bobblehead = real('Luck Bobblehead');
const FILLER = Array.from({ length: 10 }, () => 'Island');

function game(seed: number, bobbleheads: number) {
  const b = scenario({ seats: 3 }).seed(seed).define(bobblehead);
  b.seat(0)
    .library(...FILLER)
    .battlefield('Plains')
    .battlefield(...Array.from({ length: bobbleheads }, () => bobblehead.name));
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

type Game = ReturnType<typeof game>;
const results = (g: Game): number[] =>
  g.events.flatMap((e) => (e.kind === 'dieRolled' ? [e.result] : []));
const treasures = (g: Game) => getView(g.state, 0).battlefield.filter((o) => o.name === 'Treasure');

test('the card is valid', () => expect(validateCard(bobblehead)).toEqual([]));

describe('{1}, {T}: roll X dice for the X Bobbleheads you control', () => {
  test.each([1, 3, 5])(
    '%i Bobbleheads: that many dice, one tapped Treasure per even result',
    (n) => {
      for (let seed = 1; seed <= 12; seed += 1) {
        const g = game(seed, n);
        g.act(0).activate(`${bobblehead.name}[0]`, { pay: true });
        g.passAll();
        const rolled = results(g);
        expect(rolled, `seed ${seed}`).toHaveLength(n);
        for (const r of rolled) expect(r).toBeGreaterThanOrEqual(1);
        for (const r of rolled) expect(r).toBeLessThanOrEqual(6);
        const evens = rolled.filter((r) => r % 2 === 0).length;
        const made = treasures(g);
        expect(made, `seed ${seed}: ${rolled}`).toHaveLength(evens);
        for (const t of made) expect(t.tapped).toBe(true);
        g.expect.invariants();
      }
    },
  );

  // Seed 181 is the first seed whose fourteen dice show exactly seven sixes (found by playing seeds in order); the seeds before it show another count.
  test('exactly seven sixes wins the game', () => {
    const g = game(181, 14);
    g.act(0).activate(`${bobblehead.name}[0]`, { pay: true });
    g.passAll();
    expect(results(g).filter((r) => r === 6)).toHaveLength(7);
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
  });

  test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'seed %i: any other count of sixes does not win',
    (seed) => {
      const g = game(seed, 14);
      g.act(0).activate(`${bobblehead.name}[0]`, { pay: true });
      g.passAll();
      expect(results(g).filter((r) => r === 6)).not.toHaveLength(7);
      expect(g.state.result).toBeNull();
    },
  );
});
