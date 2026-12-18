// Divine Reckoning (issue 204, Mystic Intellect deck): "Each player chooses a creature they control. Destroy the rest." The real card from the golden corpus, played through the
// scenario DSL with three players: `sparePermanents` of creatures with `own` of each player, `typesOnly` and `destroy` (CR 608.2d, 101.4, 701.8, 702.12b). The ruling of 2011-09-22:
// starting with the active player, each player chooses in turn order, knowing the choices before. Other cards are SYNTHETIC or engine fixtures.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read, withoutFeature } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const RECKONING = real('Divine Reckoning');
const WALL = parsed('SYNTHETIC Unbreakable Wall', 'Creature — Wall', 'Indestructible', {
  manaCost: '{2}',
  power: '0',
  toughness: '4',
});
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const SERRA = 'Serra Angel';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const game = (inGraveyard = false) =>
  scenario({ seats: 3 })
    .define(RECKONING)
    .define(WALL)
    .seat(0)
    .hand(...(inGraveyard ? [] : [RECKONING.name]))
    .graveyard(...(inGraveyard ? [RECKONING.name] : []))
    .battlefield('Plains', { count: 7 })
    .battlefield(SERRA, ELVES)
    .library(...LIBRARY)
    .seat(1)
    .battlefield(BEARS, SPIDER, WALL.name, 'Forest')
    .library(...LIBRARY)
    .seat(2)
    .battlefield(BEARS)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

describe('Divine Reckoning', () => {
  test('the spell is read whole: each player keeps one creature, the rest are destroyed', () => {
    expect(RECKONING.faces[0]?.spell?.effect).toEqual({
      kind: 'sparePermanents',
      types: ['creature'],
      own: { players: { kind: 'eachPlayer' }, typesOnly: true, destroy: true },
    });
  });

  test('each player chooses in turn order from the active player; every other creature is destroyed together, lands stay', () => {
    const g = game();
    g.act(0).cast(RECKONING.name, { pay: true });
    g.passAll();
    // Seat 0 is the active player and chooses first, then seat 1; seat 2 has one creature and is not asked.
    expect(g.state.pending?.kind).toBe('choosePermanent');
    expect(g.state.pending?.seat).toBe(0);
    g.act(0).choosePermanents({ name: ELVES, seat: 0 });
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).choosePermanents({ name: SPIDER, seat: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(SERRA, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
    g.expect.zone(RECKONING.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('"destroy": an indestructible creature that was not chosen stays (CR 702.12b)', () => {
    const g = game();
    g.act(0).cast(RECKONING.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: SERRA, seat: 0 });
    g.act(1).choosePermanents({ name: BEARS, seat: 1 });
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('cast with flashback from the graveyard, it does the same and is exiled', () => {
    const g = game(true);
    g.act(0).cast(RECKONING.name, { pay: true, alternative: 'flashback' });
    g.passAll();
    g.act(0).choosePermanents({ name: SERRA, seat: 0 });
    g.act(1).choosePermanents({ name: SPIDER, seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(RECKONING.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the wording', () => {
  test.each([
    'Each player chooses a creature they control.',
    'Each opponent chooses a creature they control. Destroy the rest.',
    'Each player chooses a creature they control. Exile the rest.',
    'Each player chooses two creatures they control. Destroy the rest.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    const result = read(text, 'sorcery');
    expect(result.spell, text).toBeNull();
    expect(result.unparsed, text).not.toHaveLength(0);
  });

  test('with the engine feature unsupported the text is dropped whole', () => {
    expect(
      withoutFeature(
        'ability:spareDestroysRest',
        'Each player chooses a creature they control. Destroy the rest.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});
