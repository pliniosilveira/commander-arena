// The Explorers of the Deep deck, group D (issue 136): the REAL Oracle text of Bygone Marvels and Commit // Memory (the corpus's golden.jsonl) goes through the grammar as a card with
// no override, reads as supported, and is played through the engine: what the text says is what happens. Seats beyond two are used wherever the text says "each player".
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};
const marvels = load('Bygone Marvels');
const commit = load('Commit // Memory');

const FOREST_CARDS = (n: number) => Array.from({ length: n }, () => 'Forest');

test('Bygone Marvels: with eight permanent cards in the graveyard the cast trigger copies it twice, so three spells are on the stack', () => {
  const g = scenario()
    .define(marvels)
    .seat(0)
    .library('Island', { count: 5 })
    .hand(marvels.name)
    .graveyard(...FOREST_CARDS(8))
    .battlefield('Forest', 'Forest')
    .seat(1)
    .library('Island', { count: 5 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(marvels.name, { targets: ['Forest[0]'], pay: true });
  // The trigger goes on the stack above the spell and resolves first (it sees the graveyard as it was cast); each copy may choose new targets (CR 707.10c).
  g.act(0).pass();
  g.act(1).pass();
  g.expect.pending('targets', 0);
  g.act(0).chooseTargets('Forest[1]');
  g.expect.pending('targets', 0);
  g.act(0).chooseTargets('Forest[2]');
  const copies = g.state.stack.filter((o) => g.state.objects[o]?.copyOf !== undefined);
  expect(copies).toHaveLength(2);
  g.expect.stack([marvels.name, marvels.name, marvels.name]);
  g.passAll();
  // The spell and its two copies each return their own permanent card to the hand.
  expect(g.state.seats[0]?.hand).toHaveLength(3);
  g.expect.zone(marvels.name, 'exile');
  g.expect.invariants();
});

test('Bygone Marvels: with seven permanent cards the trigger does nothing (intervening if, CR 603.4)', () => {
  const g = scenario()
    .define(marvels)
    .seat(0)
    .library('Island', { count: 5 })
    .hand(marvels.name)
    .graveyard(...FOREST_CARDS(7))
    .battlefield('Forest', 'Forest')
    .seat(1)
    .library('Island', { count: 5 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(marvels.name, { targets: ['Forest[0]'], pay: true });
  g.act(0).pass();
  g.act(1).pass();
  const copies = g.state.stack.filter((o) => g.state.objects[o]?.copyOf !== undefined);
  expect(copies).toHaveLength(0);
});

test('Commit puts a spell second from the top of its owner library, and the spell never resolves', () => {
  const g = scenario({ seats: 3 })
    .define(commit)
    .seat(0)
    .library('Island', { count: 5 })
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .seat(1)
    .library('Plains', { count: 5 })
    .hand(commit.name)
    .battlefield('Island', { count: 4 })
    .seat(2)
    .library('Swamp', { count: 5 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
  g.act(0).pass();
  g.act(1).cast(commit.name, { face: 0, targets: ['Lightning Bolt'], pay: true });
  g.passAll();
  g.expect.life(1, 40);
  expect(g.state.seats[0]?.library[1]).toBe(g.id('Lightning Bolt'));
  expect(g.state.seats[0]?.library).toHaveLength(6);
  g.expect.invariants();
});

test('Commit puts a nonland permanent second from the top of its owner library', () => {
  const g = scenario({ seats: 3 })
    .define(commit)
    .seat(0)
    .library('Island', { count: 5 })
    .battlefield('Grizzly Bears', 'Forest')
    .seat(1)
    .library('Plains', { count: 5 })
    .hand(commit.name)
    .battlefield('Island', { count: 4 })
    .seat(2)
    .library('Swamp', { count: 5 })
    .at('precombatMain', { active: 1, turn: 2 })
    .build();
  g.act(1).cast(commit.name, { face: 0, targets: [{ name: 'Grizzly Bears' }], pay: true });
  g.passAll();
  g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
  expect(g.state.seats[0]?.library[1]).toBe(g.id('Grizzly Bears'));
  g.expect.invariants();
});

test('Memory (aftermath): every player shuffles their hand and graveyard into their library and draws seven, then it is exiled', () => {
  const g = scenario({ seats: 3 })
    .define(commit)
    .seat(0)
    .library('Island', { count: 20 })
    .hand('Plains', 'Plains')
    .graveyard(commit.name, 'Lightning Bolt')
    .battlefield('Island', { count: 6 })
    .seat(1)
    .library('Plains', { count: 20 })
    .hand('Forest')
    .graveyard('Grizzly Bears')
    .seat(2)
    .library('Swamp', { count: 20 })
    .hand('Swamp', 'Swamp', 'Swamp')
    .graveyard('Typhoid Rats', 'Typhoid Rats')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(commit.name, { face: 1, pay: true });
  g.passAll();
  for (const seat of [0, 1, 2]) {
    expect(g.state.seats[seat]?.hand, `hand of ${seat}`).toHaveLength(7);
    expect(g.state.seats[seat]?.graveyard, `graveyard of ${seat}`).toHaveLength(0);
  }
  g.expect.zone(commit.name, 'exile');
  g.expect.invariants();
});
