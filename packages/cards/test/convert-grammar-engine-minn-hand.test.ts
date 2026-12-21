// Inscription of Insight and Mordenkainen (the Minn deck): the REAL cards of the golden corpus, read through the grammar only and played through applyAction.
// Inscription of Insight: "Target player creates an X/X blue Illusion creature token, where X is the number of cards in their hand": "their" is the player who creates the token, counted
// as the mode is performed (CR 111.2, 402.1, 608.2c); kicked, any number of the modes, performed in the order written (CR 700.2, 702.33d, 608.2c).
// Mordenkainen's −10: "Exchange your hand and library, then shuffle. You get an emblem with \"You have no maximum hand size.\"" (CR 701.12d, 701.12f, 701.24, 114.1, 402.2); the cards put
// into the hand are not drawn (CR 121.1). Stand-ins are the engine's real fixtures (basic lands, Grizzly Bears, Llanowar Elves).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const INSIGHT = real('Inscription of Insight');
const MORDENKAINEN = real('Mordenkainen');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';

function names(g: ScenarioGame, ids: readonly string[]): string[] {
  return ids.map((id) => {
    const obj = g.state.objects[id as keyof typeof g.state.objects];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });
}

function hand(g: ScenarioGame, seat: 0 | 1 | 2): string[] {
  return names(g, g.state.seats[seat]?.hand ?? []);
}

function library(g: ScenarioGame, seat: 0 | 1 | 2): string[] {
  return names(g, g.state.seats[seat]?.library ?? []);
}

function tokensOf(g: ScenarioGame, seat: 0 | 1 | 2) {
  return g.find({ name: 'Illusion', zone: 'battlefield', seat });
}

describe('Inscription of Insight', () => {
  test('third mode: the target player creates an X/X, X the cards in that player’s hand (three seats)', () => {
    const g = scenario({ seats: 3 })
      .define(INSIGHT)
      .seat(0)
      .hand(INSIGHT.name, 'Forest')
      .battlefield('Island', { count: 4 })
      .library('Plains', 'Plains')
      .seat(1)
      .hand('Swamp')
      .library('Plains')
      .seat(2)
      .hand('Swamp', 'Mountain', 'Plains')
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(INSIGHT.name, { kicked: false, modes: [2], targets: [{ player: 2 }], pay: true });
    g.passAll();
    const [token] = tokensOf(g, 2);
    if (token === undefined) throw new Error('no token for seat 2');
    g.expect.pt(token.id, 3, 3);
    expect(tokensOf(g, 0)).toEqual([]);
    expect(tokensOf(g, 1)).toEqual([]);
    // CR 111.2: the player who creates the token owns it.
    expect(token.owner).toBe(2);
    g.expect.invariants();
  });

  test('kicked: all three modes in the order written, so the returned creatures count in its owner’s hand', () => {
    const g = scenario()
      .define(INSIGHT)
      .seat(0)
      .hand(INSIGHT.name)
      .battlefield('Island', { count: 8 })
      .library('Forest', { label: 'a' })
      .library('Plains', { label: 'b' })
      .library('Swamp', { label: 'c' })
      .library('Mountain', { label: 'd' })
      .seat(1)
      .hand('Swamp', 'Swamp')
      .battlefield(BEARS)
      .battlefield(ELVES)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    // CR 601.2b: the kicker is announced first, then any number of modes, since the spell was kicked.
    g.act(0)
      .cast(INSIGHT.name, { kicked: true })
      .modes(0, 1, 2)
      .targets([BEARS, ELVES, { player: 1 }])
      .pay();
    g.passAll();
    // Scry 2: the top two are looked at; the Forest goes to the bottom, the Plains stays on top.
    g.act(0).arrange({ top: ['b'], other: ['a'] });
    g.passAll();
    expect(hand(g, 0).sort()).toEqual(['Plains', 'Swamp']);
    expect(hand(g, 1).sort()).toEqual([BEARS, ELVES, 'Swamp', 'Swamp']);
    const [token] = tokensOf(g, 1);
    if (token === undefined) throw new Error('no token for seat 1');
    g.expect.pt(token.id, 4, 4);
    g.expect.invariants();
  });
});

function mordenkainenGame(seats: 2 | 3 = 2) {
  let b = scenario({ seats })
    .define(MORDENKAINEN)
    .seat(0)
    .battlefield(MORDENKAINEN.name, { counters: { loyalty: 10 } })
    .hand('Mountain', BEARS)
    .library('Forest', 'Plains', 'Swamp', 'Island', 'Forest', 'Plains', 'Swamp', 'Island', 'Forest')
    .seat(1)
    .hand('Swamp')
    .library('Plains', 'Plains', 'Plains');
  if (seats === 3) b = b.seat(2).hand('Mountain').library('Plains', 'Plains', 'Plains');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Mordenkainen', () => {
  test('−2: the Dog Illusion is twice the cards in its controller’s hand, and changes with it', () => {
    const g = mordenkainenGame();
    g.act(0).activate(MORDENKAINEN.name, { ability: 1 });
    g.passAll();
    const [dog] = g.find({ name: 'Dog Illusion', zone: 'battlefield', seat: 0 });
    if (dog === undefined) throw new Error('no Dog Illusion');
    g.expect.pt(dog.id, 4, 4);
    g.act(0).playLand('Mountain');
    g.expect.pt(dog.id, 2, 2);
  });

  test('−10: hand and library are exchanged, nothing is drawn, and the emblem keeps nine cards past cleanup (three seats)', () => {
    const g = mordenkainenGame(3);
    g.act(0).activate(MORDENKAINEN.name, { ability: 2 });
    g.passAll();
    expect(hand(g, 0).sort()).toEqual(
      [
        'Forest',
        'Forest',
        'Forest',
        'Island',
        'Island',
        'Plains',
        'Plains',
        'Swamp',
        'Swamp',
      ].sort(),
    );
    expect(library(g, 0).sort()).toEqual([BEARS, 'Mountain']);
    expect(g.state.seats[0]?.cardsDrawnThisTurn).toBe(0);
    // The other players keep their own zones.
    expect(hand(g, 1)).toEqual(['Swamp']);
    expect(hand(g, 2)).toEqual(['Mountain']);
    // CR 401.1, 402.3: the opponents see neither the new hand nor the library.
    expect(JSON.stringify(getView(g.state, 1))).not.toContain(BEARS);
    // CR 402.2, 514.1: no maximum hand size, so the cleanup step asks no discard.
    g.advanceTo('upkeep', { turn: 'next' });
    expect(hand(g, 0)).toHaveLength(9);
    g.expect.invariants();
  });
});
