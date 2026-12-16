// Nascent Metamorph (Arcane Maelstrom deck, group G7): "Whenever this creature attacks or blocks, target opponent reveals cards from the top of their library until they reveal a creature
// card. This creature becomes a copy of that card until end of turn. Then that player puts all cards revealed this way on the bottom of their library in a random order." The REAL Oracle text
// (the golden corpus) goes through the grammar with no override and is played through applyAction, with three seats. Rules pinned: CR 701.20a (reveal until), CR 707.2 and 707.2b (a copy of a
// card in a library), CR 613.1a and 611.2a (a layer 1 effect until end of turn), CR 401.4 and 401.5 (all the cards revealed, the creature card too, to the bottom in a random order), CR 115.1
// (target opponent: one of two), CR 603.2c (attacks or blocks: one ability for each event). The other cards are SYNTHETIC (invented names, no real card data) and basic lands.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden, type StoredCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function supported(stored: StoredCard, label: string): CardDefinition {
  const imported = importCard(stored, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, label).toEqual([]);
  expect(imported.support.reasons, label).toEqual([]);
  expect(imported.support.status, label).toBe('supported');
  return imported.definition;
}

const GOLD = GOLDEN.find((c) => c.name === 'Nascent Metamorph');
if (GOLD === undefined) throw new Error('Nascent Metamorph is not in the golden corpus');
const METAMORPH = supported(fromGoldenCard(GOLD), GOLD.name);

const BRUTE = supported(
  syntheticCard({
    name: 'Synthetic Library Brute',
    manaCost: '{3}{G}',
    typeLine: 'Creature — Ape',
    oracleText: 'Trample',
    power: '4',
    toughness: '5',
  }),
  'Synthetic Library Brute',
);

const PADDING = Array.from({ length: 12 }, () => 'Plains');

/** Three seats; seat 0 has the Metamorph. Seat 1 and seat 2 libraries are `top1` and `top2`, top first. */
function table(top1: readonly string[], top2: readonly string[] = ['Forest', BRUTE.name]) {
  return scenario({ seats: 3 })
    .define(METAMORPH)
    .define(BRUTE)
    .seat(0)
    .library(...PADDING)
    .battlefield(METAMORPH.name)
    .seat(1)
    .library(...top1, ...PADDING)
    .seat(2)
    .library(...top2, ...PADDING)
    .at('precombatMain', { active: 0, turn: 4 })
    .build();
}

const attack = (g: ScenarioGame, defender: 1 | 2, aim: 1 | 2) => {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: METAMORPH.name, target: { player: defender } }]);
  if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ player: aim });
  g.passAll();
  return g;
};

/** The Metamorph as the game sees it now, after every layer. */
const seen = (g: ScenarioGame) => {
  const id = g.id(METAMORPH.name);
  const view = getView(g.state, 0).battlefield.find((o) => o.id === id);
  if (view === undefined) throw new Error('the Metamorph is not on the battlefield');
  return view;
};
const name = (g: ScenarioGame) => seen(g).name;
const library = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  (g.state.seats[seat]?.library ?? []).map((id) => {
    const cardId = g.state.objects[id]?.card;
    const card = cardId == null ? undefined : g.state.cards[cardId];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

describe('Nascent Metamorph (reveal until a creature card, become a copy of it)', () => {
  test('the card is valid', () => {
    expect(validateCard(METAMORPH)).toEqual([]);
  });

  test('attacking: it becomes a copy of the first creature card of the target opponent, which goes to the bottom with the cards before it', () => {
    const g = attack(table(['Swamp', 'Island', BRUTE.name]), 1, 1);
    const d = seen(g);
    expect([d.name, d.power, d.toughness]).toEqual([BRUTE.name, 4, 5]);
    const cards = library(g, 1);
    expect(cards.slice(-3).sort()).toEqual(['Island', 'Swamp', BRUTE.name].sort());
    expect(cards).toHaveLength(3 + PADDING.length);
    g.expect.invariants();
  });

  test('the other opponent may be the target while the first is attacked', () => {
    const g = attack(table(['Swamp', BRUTE.name]), 1, 2);
    expect(name(g)).toBe(BRUTE.name);
    // Seat 2 revealed Forest and the Brute; seat 1 was not touched.
    expect(library(g, 1).slice(0, 2)).toEqual(['Swamp', BRUTE.name]);
    expect(library(g, 2).slice(-2).sort()).toEqual(['Forest', BRUTE.name].sort());
  });

  test('with no creature card in the library nothing is copied and every card comes back', () => {
    const g = attack(table(['Swamp', 'Island'], ['Forest']), 1, 1);
    expect(name(g)).toBe(METAMORPH.name);
    expect([...library(g, 1)].sort()).toEqual(['Island', 'Swamp', ...PADDING].sort());
    g.expect.invariants();
  });

  test('blocking works the same way', () => {
    const g = scenario({ seats: 3 })
      .define(METAMORPH)
      .define(BRUTE)
      .seat(0)
      .library('Swamp', BRUTE.name, ...PADDING)
      .battlefield('Grizzly Bears')
      .seat(1)
      .library(...PADDING)
      .battlefield(METAMORPH.name)
      .seat(2)
      .library(...PADDING)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 1 } }]);
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: METAMORPH.name, attacker: 'Grizzly Bears' }]);
    if (g.state.pending?.kind === 'targets') g.act(1).chooseTargets({ player: 0 });
    g.passAll();
    // Seat 1 blocked: the target opponent is seat 0, whose library is revealed.
    expect(name(g)).toBe(BRUTE.name);
    expect(library(g, 1)).toHaveLength(PADDING.length);
  });
});
