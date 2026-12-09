// Typhoid Mary, Fractured (Doom Prevails deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction at two, three and four seats. "Whenever ~ attacks, choose one at random. If you discarded a card this turn, you choose one instead." and its three named modes.
// Pins: CR 700.2 and 603.3c (the mode of a triggered ability is chosen as it goes on the stack: by the seeded generator of the state, or by the controller), CR 701.9 (the discard is
// read from the turn log by seat), CR 608.2c (the instructions of the mode run in order), CR 119.3 (life loss and gain), CR 111.10a (Treasure token).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const MARY = real('Typhoid Mary, Fractured');
const M = MARY.name;
// SYNTHETIC "target player discards a card": the discard of the tests.
const MIND = importCard(
  fromGoldenCard({
    oracleId: null,
    name: 'SYNTHETIC Mind Sliver',
    layout: 'normal',
    colorIdentity: ['B'],
    edhrecRank: null,
    faces: [
      {
        name: 'SYNTHETIC Mind Sliver',
        manaCost: '{B}',
        typeLine: 'Instant',
        oracleText: 'Target player discards a card.',
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: ['B'],
      },
    ],
    source: 'SYNTHETIC',
  } as never),
  undefined,
  NO_OVERRIDES,
).definition;
const LIB = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid and its trigger chooses one mode at random unless a card was discarded', () => {
  expect(validateCard(MARY)).toEqual([]);
  const trigger = MARY.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  expect(trigger?.kind === 'triggered' && trigger.chooseModes).toEqual({
    min: 1,
    max: 1,
    random: true,
    randomUnlessDiscarded: true,
  });
  expect(trigger?.kind === 'triggered' && trigger.modes).toHaveLength(3);
});

function game(seed: number, seats: 2 | 3 | 4 = 2): ScenarioGame {
  let b = scenario({ seats })
    .define(MARY)
    .define(MIND)
    .seed(seed)
    .seat(0)
    .library(...LIB)
    .hand('SYNTHETIC Mind Sliver', 'Plains')
    .battlefield('Swamp')
    .battlefield(M, { label: 'mary' });
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2 | 3).library(...LIB);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const chosen = (g: ScenarioGame): readonly number[] | undefined => {
  const top = g.state.stack[g.state.stack.length - 1];
  return top === undefined ? undefined : g.state.objects[top]?.stack?.chosenModes;
};

function attack(g: ScenarioGame): void {
  g.advanceTo('declareAttackers');
  g.act(0).attack([M], { player: 1 });
}

describe('without a discard the seeded generator picks the mode', () => {
  test('every mode is picked by some seed, each does what its text says, and a pick is repeatable', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 80 && seen.size < 3; seed += 1) {
      const g = game(seed, 3);
      attack(g);
      expect(g.state.pending?.kind).toBe('priority');
      const modes = chosen(g);
      expect(modes).toHaveLength(1);
      const again = game(seed, 3);
      attack(again);
      expect(chosen(again)).toEqual(modes);
      const mode = modes?.[0] ?? -1;
      if (seen.has(mode)) continue;
      seen.add(mode);
      const hand = g.state.seats[0]?.hand.length ?? 0;
      g.passAll();
      if (mode === 0) {
        expect(g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 })).toHaveLength(1);
      } else if (mode === 1) {
        expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
      } else {
        // Each opponent loses 2 life, at every seat, and the controller gains 2 (CR 119.3).
        expect(g.state.seats[0]?.life).toBe(42);
        expect(g.state.seats[1]?.life).toBe(38);
        expect(g.state.seats[2]?.life).toBe(38);
      }
      g.expect.invariants();
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });
});

describe('after a discard this turn the controller chooses', () => {
  test.each([2, 3, 4] as const)(
    'at %i seats every mode can be chosen and none is drawn',
    (seats) => {
      for (const pick of [0, 1, 2]) {
        const g = game(7, seats);
        g.act(0).cast('SYNTHETIC Mind Sliver', { targets: [{ player: 0 }], pay: true });
        g.passAll();
        attack(g);
        expect(g.state.pending?.kind).toBe('chooseModes');
        g.act(0).choose({ kind: 'chooseModes', modes: [pick] });
        expect(chosen(g)).toEqual([pick]);
        g.passAll();
        if (pick === 0) {
          expect(g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 })).toHaveLength(1);
        } else if (pick === 2) {
          for (let s = 1; s < seats; s += 1) expect(g.state.seats[s]?.life).toBe(38);
          expect(g.state.seats[0]?.life).toBe(42);
        }
      }
    },
  );

  test('a discard by an opponent does not count: the mode is still drawn', () => {
    const g = game(7, 3);
    g.act(0).cast('SYNTHETIC Mind Sliver', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    attack(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect(chosen(g)).toHaveLength(1);
  });
});
