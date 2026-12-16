// Dina's Guidance (issue 1057, deck support Meren). The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario with
// three seats and is played through applyAction. Pins: CR 701.23a and 701.23b (the search, a card with a stated quality may be found or not), CR 701.20 (the card is revealed), CR 608.2d (the
// player chooses where the card goes, as the effect resolves), CR 701.24 (the shuffle comes last), CR 102.2 (the other seats are untouched).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const guidance = real("Dina's Guidance");
const NAME = guidance.name;
const LIBRARY = ['Grizzly Bears', 'Island', 'Forest', 'Swamp'];

const board = () =>
  scenario({ seats: 3 })
    .define(guidance)
    .seat(0)
    .library(...LIBRARY)
    .hand(NAME)
    .battlefield('Swamp', 'Forest', 'Forest')
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

type Game = ReturnType<typeof board>;

const bears = (g: Game, zone: 'hand' | 'graveyard' | 'library') =>
  g.find({ name: 'Grizzly Bears', zone, seat: 0 });

/** Casts the instant and resolves it up to the choice of the creature card. */
function searchStep(g: Game) {
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  g.expect.pending('chooseCards', 0);
}

describe("Dina's Guidance is valid and supported", () => {
  test('valid, and a search with the hand-or-graveyard choice', () => {
    expect(validateCard(guidance)).toEqual([]);
    const json = JSON.stringify(guidance.faces);
    expect(json).toContain('"kind":"search"');
    expect(json).toContain('"handOrGraveyard":true');
    expect(json).toContain('"reveal":true');
    expect(json).toContain('"shuffle":true');
  });
});

describe('the card found goes into the hand or the graveyard, as the player chooses (CR 608.2d)', () => {
  test('declining the graveyard puts the creature card into the hand', () => {
    const g = board();
    searchStep(g);
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    expect(bears(g, 'hand')).toHaveLength(1);
    expect(bears(g, 'graveyard')).toHaveLength(0);
    g.expect.eventLog([{ kind: 'libraryShuffled', seat: 0 }], { since: 0 });
    g.expect.librarySize(0, LIBRARY.length - 1);
    g.expect.invariants();
  });

  test('accepting puts the creature card into the graveyard', () => {
    const g = board();
    searchStep(g);
    g.act(0).chooseCards('Grizzly Bears');
    g.act(0).accept();
    expect(bears(g, 'graveyard')).toHaveLength(1);
    expect(bears(g, 'hand')).toHaveLength(0);
    g.expect.librarySize(0, LIBRARY.length - 1);
    g.expect.invariants();
  });

  test('only a creature card can be found, and the other libraries are untouched', () => {
    const g = board();
    searchStep(g);
    const island = g.id({ name: 'Island', seat: 0, zone: 'library' });
    expect(g.act(0).try.action({ kind: 'chooseCards', objects: [island] }).ok).toBe(false);
    g.act(0).chooseCards('Grizzly Bears');
    g.act(0).decline();
    g.expect.librarySize(1, LIBRARY.length);
    g.expect.librarySize(2, LIBRARY.length);
  });

  test('finding no card (CR 701.23b) asks nothing, and the library is still shuffled', () => {
    const g = board();
    searchStep(g);
    g.act(0).chooseCards();
    g.expect.pending('priority', 0);
    expect(bears(g, 'hand')).toHaveLength(0);
    expect(bears(g, 'graveyard')).toHaveLength(0);
    g.expect.eventLog([{ kind: 'libraryShuffled', seat: 0 }], { since: 0 });
  });
});

describe('what the grammar refuses (a card is supported or not, never half run)', () => {
  const status = (text: string) =>
    parseOnly(syntheticCard({ name: 'SYNTHETIC Probe', typeLine: 'Instant', oracleText: text }))
      .support.status;

  test('the real wording is supported', () => {
    expect(
      status(
        'Search your library for a creature card, reveal it, put it into your hand or graveyard, then shuffle.',
      ),
    ).toBe('supported');
  });

  test('several cards cannot be put "into your hand or graveyard"', () => {
    expect(
      status(
        'Search your library for up to two creature cards, reveal them, put them into your hand or graveyard, then shuffle.',
      ),
    ).not.toBe('supported');
  });
});
