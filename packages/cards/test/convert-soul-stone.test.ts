// The Soul Stone, its REAL Oracle text from the golden corpus, through the grammar with no override and played. Pins: CR 701.64a-b (harness, a designation: once, not copiable, lost on a
// zone change) and CR 702.186b (the ∞ ability exists only while the permanent is harnessed on the battlefield).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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

const STONE = real('The Soul Stone');
const STEEL = real('Sculpting Steel');
const RIFT = real('Cyclonic Rift');

const SWAMPS = Array<string>(14).fill('Swamp');
const LIBRARY = Array<string>(10).fill('Swamp');

function game(): ScenarioGame {
  return scenario({ seats: 3 })
    .define(STONE)
    .define(STEEL)
    .define(RIFT)
    .seat(0)
    .hand(STEEL.name)
    .library(...LIBRARY)
    .graveyard('Grizzly Bears')
    .battlefield(STONE.name, ...SWAMPS, 'Llanowar Elves')
    .seat(1)
    .library(...LIBRARY)
    .hand(RIFT.name)
    .battlefield('Island', 'Island')
    .seat(2)
    .library(...LIBRARY)
    .build();
}

function harness(g: ScenarioGame): void {
  g.act(0).activate(STONE.name, { pay: true });
  g.passAll();
}

/** To seat 0's next upkeep (two other turns pass in a three-player game). */
function nextUpkeep(g: ScenarioGame): void {
  do g.advanceTo('upkeep', { turn: 'next' });
  while (g.state.turn.activeSeat !== 0);
}

const harnessed = (g: ScenarioGame) =>
  g.find({ name: STONE.name }).map((o) => o.harnessed === true);

test('the card is valid', () => {
  expect(validateCard(STONE)).toEqual([]);
});

describe('The Soul Stone', () => {
  test('not harnessed, it has no upkeep ability', () => {
    const g = game();
    nextUpkeep(g);
    expect(g.state.pending?.kind).not.toBe('targets');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('harnessed, it returns a creature card at your upkeep', () => {
    const g = game();
    harness(g);
    expect(harnessed(g)).toEqual([true]);
    g.expect.zone('Llanowar Elves', 'exile', { seat: 0 });
    g.expect.eventLog([{ kind: 'becameHarnessed' }]);
    nextUpkeep(g);
    g.expect.stack([`${STONE.name} (ability)`]);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    expect(g.view(1).battlefield.some((o) => o.harnessed === true)).toBe(true);
    g.expect.invariants();
  });

  test('a copy of a harnessed Stone is not harnessed (CR 701.64b)', () => {
    const g = game();
    harness(g);
    g.act(0).cast(STEEL.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: STONE.name, zone: 'battlefield' });
    g.passAll();
    expect(harnessed(g).sort()).toEqual([false, true]);
  });

  test('a Stone that left the battlefield and came back is not harnessed (CR 400.7)', () => {
    const g = game();
    harness(g);
    g.pass(0);
    g.act(1).cast(RIFT.name, { targets: [STONE.name], pay: true });
    g.passAll();
    g.expect.zone(STONE.name, 'hand', { seat: 0 });
    g.act(0).cast(STONE.name, { pay: true });
    g.passAll();
    expect(harnessed(g)).toEqual([false]);
  });
});
