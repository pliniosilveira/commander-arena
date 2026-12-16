// Pako, Arcane Retriever (Arcane Maelstrom deck, group G12a): "Whenever Pako attacks, exile the top card of each player's library and put a fetch counter on each of them. Put a +1/+1
// counter on Pako for each noncreature card exiled this way." The REAL Oracle text (the golden corpus) goes through the grammar with no override and is played through applyAction, at
// tables of three and four seats. Rules pinned: CR 701.13 (exile the top card of every library), CR 101.4 (every player), CR 122.1 (the counters), CR 608.2c (the cards exiled this way are
// those of this resolution, "each of them" is each of them and nothing else), CR 205.2 (a noncreature card), CR 603.2 (a trigger of the attack). The other cards are SYNTHETIC (invented names,
// no real card data) and basic lands.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const GOLD = GOLDEN.find((c) => c.name === 'Pako, Arcane Retriever');
if (GOLD === undefined) throw new Error('Pako, Arcane Retriever is not in the golden corpus');
const PAKO = supported(fromGoldenCard(GOLD), GOLD.name);

const BRUTE = supported(
  syntheticCard({
    name: 'Synthetic Library Brute',
    manaCost: '{3}{G}',
    typeLine: 'Creature — Ape',
    oracleText: '',
    power: '4',
    toughness: '5',
  }),
  'Synthetic Library Brute',
);
const GOLEM = supported(
  syntheticCard({
    name: 'Synthetic Library Golem',
    manaCost: '{3}',
    typeLine: 'Artifact Creature — Golem',
    oracleText: '',
    power: '2',
    toughness: '2',
  }),
  'Synthetic Library Golem',
);
const TRINKET = supported(
  syntheticCard({
    name: 'Synthetic Library Trinket',
    manaCost: '{2}',
    typeLine: 'Artifact',
    oracleText: '',
  }),
  'Synthetic Library Trinket',
);
const SPELL = supported(
  syntheticCard({
    name: 'Synthetic Library Spell',
    manaCost: '{1}{U}',
    typeLine: 'Sorcery',
    oracleText: 'You gain 1 life.',
  }),
  'Synthetic Library Spell',
);

const PADDING = Array.from({ length: 12 }, () => 'Mountain');

/** `tops[i]` is the top of seat i's library, top first; Pako is seat 0's. */
function table(tops: readonly (readonly string[])[]): ScenarioGame {
  let b = scenario({ seats: tops.length as 3 | 4 })
    .define(PAKO)
    .define(BRUTE)
    .define(GOLEM)
    .define(TRINKET)
    .define(SPELL);
  tops.forEach((top, seat) => {
    b = b.seat(seat).library(...top, ...PADDING);
    if (seat === 0) b = b.battlefield(PAKO.name);
  });
  return b.at('precombatMain', { active: 0, turn: 4 }).build();
}

const attack = (g: ScenarioGame) => {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: PAKO.name, target: { player: 1 } }]);
  g.passAll();
  return g;
};

const pako = (g: ScenarioGame) => g.state.objects[g.id(PAKO.name)];
const counters = (g: ScenarioGame, name: string, seat: number) =>
  Object.entries(g.state.objects[g.id({ name, seat })]?.counters ?? {}).filter(([, n]) => n > 0);

describe('Pako, Arcane Retriever (exile the top card of each library, a fetch counter on each, +1/+1 for each noncreature)', () => {
  test('the card is valid', () => {
    expect(validateCard(PAKO)).toEqual([]);
  });

  test('three seats: every top card is exiled with a fetch counter and Pako grows for each noncreature one', () => {
    const g = attack(table([[BRUTE.name], [TRINKET.name], ['Plains']]));
    g.expect.zone(BRUTE.name, 'exile', { seat: 0 });
    g.expect.zone(TRINKET.name, 'exile', { seat: 1 });
    g.expect.zone('Plains', 'exile', { seat: 2 });
    expect(counters(g, BRUTE.name, 0)).toEqual([['fetch', 1]]);
    expect(counters(g, TRINKET.name, 1)).toEqual([['fetch', 1]]);
    expect(counters(g, 'Plains', 2)).toEqual([['fetch', 1]]);
    // The artifact and the land are noncreature; the creature card is not.
    expect(pako(g)?.counters['+1/+1']).toBe(2);
    g.expect.invariants();
  });

  test('four seats: each of the four cards gets a counter, an artifact creature card is a creature card', () => {
    const g = attack(table([[SPELL.name], [GOLEM.name], [BRUTE.name], [TRINKET.name]]));
    for (const [name, seat] of [
      [SPELL.name, 0],
      [GOLEM.name, 1],
      [BRUTE.name, 2],
      [TRINKET.name, 3],
    ] as const) {
      g.expect.zone(name, 'exile', { seat });
      expect(counters(g, name, seat)).toEqual([['fetch', 1]]);
    }
    expect(pako(g)?.counters['+1/+1']).toBe(2);
    g.expect.invariants();
  });

  test('only creature cards: the fetch counters are put and Pako gets no counter', () => {
    const g = attack(table([[BRUTE.name], [GOLEM.name], [BRUTE.name]]));
    expect(counters(g, GOLEM.name, 1)).toEqual([['fetch', 1]]);
    expect(pako(g)?.counters['+1/+1'] ?? 0).toBe(0);
    g.expect.invariants();
  });

  test('a player with an empty library gets nothing exiled, and the others are counted as usual', () => {
    const g = scenario({ seats: 3 })
      .define(PAKO)
      .define(TRINKET)
      .seat(0)
      .library(TRINKET.name, ...PADDING)
      .battlefield(PAKO.name)
      .seat(1)
      .library()
      .seat(2)
      .library('Plains', ...PADDING)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    attack(g);
    expect(counters(g, TRINKET.name, 0)).toEqual([['fetch', 1]]);
    expect(counters(g, 'Plains', 2)).toEqual([['fetch', 1]]);
    expect(pako(g)?.counters['+1/+1']).toBe(2);
    g.expect.invariants();
  });

  test('cards already in exile, a fetch counter on them or not, are not the cards exiled this way', () => {
    const g = scenario({ seats: 3 })
      .define(PAKO)
      .define(BRUTE)
      .define(TRINKET)
      .define(SPELL)
      .seat(0)
      .library(BRUTE.name, ...PADDING)
      .battlefield(PAKO.name)
      .exile(TRINKET.name, SPELL.name)
      .seat(1)
      .library(BRUTE.name, ...PADDING)
      .seat(2)
      .library(BRUTE.name, ...PADDING)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    attack(g);
    // Three creature cards were exiled this way: no counter for Pako, and the old cards got none.
    expect(pako(g)?.counters['+1/+1'] ?? 0).toBe(0);
    expect(counters(g, TRINKET.name, 0)).toEqual([]);
    expect(counters(g, SPELL.name, 0)).toEqual([]);
    g.expect.invariants();
  });
});

describe('the wordings stay honest where nothing was exiled this way', () => {
  const status = (text: string) =>
    importCard(
      syntheticCard({
        name: 'Synthetic Probe',
        manaCost: '{1}{R}',
        typeLine: 'Creature — Dog',
        oracleText: text,
        power: '1',
        toughness: '1',
      }),
      undefined,
      NO_OVERRIDES,
    ).support.status;

  test('"for each noncreature card exiled this way" after an instruction that exiled nothing is not read', () => {
    expect(
      status(
        'Whenever ~ attacks, draw a card. Put a +1/+1 counter on ~ for each noncreature card exiled this way.',
      ),
    ).toBe('unsupported');
  });

  test('"each of them" after an exile from one library alone is not read as the cards of every library', () => {
    expect(
      status(
        'Whenever ~ attacks, exile the top card of target player\u2019s library and put a fetch counter on each of them.',
      ),
    ).toBe('unsupported');
  });

  test('the other card types are read the same way', () => {
    expect(
      status(
        "Whenever ~ attacks, exile the top card of each player's library. Put a +1/+1 counter on ~ for each nonland card exiled this way.",
      ),
    ).toBe('supported');
  });
});
