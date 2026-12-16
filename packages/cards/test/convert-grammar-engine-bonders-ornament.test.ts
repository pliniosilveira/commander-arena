// Bonder's Ornament (Arcane Maelstrom deck, group G1): "{4}, {T}: Each player who controls a permanent named ~ draws a card." The REAL Oracle text (the golden corpus) goes through the
// grammar with no override and is played through applyAction. Rules pinned: CR 201.2 (a name is a characteristic; the tilde is the card's whole name), CR 102.1 and 109.4 (the players
// who control a permanent of the kind, each once however many they control), CR 101.4 (three seats: every such player draws, in turn order), CR 400.7 (a card with the name in a
// graveyard is not a permanent). The other permanents of the table are SYNTHETIC (invented names, no real card data).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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

const GOLD = GOLDEN.find((c) => c.name === "Bonder's Ornament");
if (GOLD === undefined) throw new Error("Bonder's Ornament is not in the golden corpus");
const ORNAMENT = supported(fromGoldenCard(GOLD), GOLD.name);

/** A SYNTHETIC artifact that is not named like the Ornament. */
const TRINKET = supported(
  syntheticCard({ name: 'Synthetic Trinket', manaCost: '{1}', typeLine: 'Artifact' }),
  'Synthetic Trinket',
);

const LIBRARY = Array.from({ length: 10 }, () => 'Island');
const PAY = ['Island', 'Island', 'Island', 'Island'] as const;

/** Three seats; seat 0 has the Ornament it activates and four Islands to pay with. */
function table(others: { seat1: readonly string[]; seat2: readonly string[] }) {
  return scenario({ seats: 3 })
    .define(ORNAMENT)
    .define(TRINKET)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(ORNAMENT.name, ...PAY)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...others.seat1)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(...others.seat2)
    .at('precombatMain', { active: 0, turn: 4 })
    .build();
}

describe("Bonder's Ornament (a permanent named ~)", () => {
  test('the card is valid', () => {
    expect(validateCard(ORNAMENT)).toEqual([]);
  });

  test('the activator draws one card and a player without an Ornament draws none', () => {
    const g = table({ seat1: [TRINKET.name], seat2: [] });
    g.expect.handSize(0, 0);
    g.act(0).activate(ORNAMENT.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test('each player who controls one draws, with three seats', () => {
    const g = table({ seat1: [ORNAMENT.name], seat2: [ORNAMENT.name] });
    g.act(0).activate(ORNAMENT.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
    g.expect.invariants();
  });

  test('only the opponent who controls one draws, not the other', () => {
    const g = table({ seat1: [], seat2: [ORNAMENT.name] });
    g.act(0).activate(ORNAMENT.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 1);
  });

  test('a player with two of them draws one card (CR 102.1)', () => {
    const g = table({ seat1: [ORNAMENT.name, ORNAMENT.name], seat2: [] });
    g.act(0).activate(ORNAMENT.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 0);
  });

  test('one in a graveyard is not a permanent: its owner draws nothing (CR 400.7)', () => {
    const g = scenario({ seats: 3 })
      .define(ORNAMENT)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ORNAMENT.name, ...PAY)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(ORNAMENT.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).activate(ORNAMENT.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
  });

  test('a card that has a shorter name stays unsupported: the tilde could be either name', () => {
    const imported = importCard(
      syntheticCard({
        name: 'Bonder, Synthetic Ornament',
        typeLine: 'Legendary Artifact',
        oracleText: '{T}: Each player who controls a permanent named Bonder draws a card.',
      }),
      undefined,
      NO_OVERRIDES,
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
