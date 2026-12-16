// Arm for Battle deck (issue 193), group G1: the REAL Jaya's Immolating Inferno of the golden corpus, read through the grammar only (no override) and played through applyAction at a
// table of three seats, so the targets are spread across opponents, never read for one. Pins: CR 205.4e (a legendary instant or sorcery needs a legend to be cast), CR 115.1 and
// 601.2b-c (X is announced, then up to three targets of any kind are chosen), CR 115.3 (a target is chosen once: ruling 2018-04-27), CR 120.3 (damage), CR 608.2b (an illegal target is not
// affected). The creatures that stand in for the board are real engine fixtures; the legend is SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const LEGEND = parsed('SYNTHETIC Legend', 'Legendary Creature — Human', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
  colors: ['R'],
});
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const inferno = real("Jaya's Immolating Inferno");

test("Jaya's Immolating Inferno is valid, a legendary sorcery with a slot of up to three targets", () => {
  expect(validateCard(inferno)).toEqual([]);
  expect(inferno.faces[0]?.supertypes).toContain('legendary');
  expect(inferno.faces[0]?.spell?.targets).toEqual([
    { id: 't1', what: { kind: 'anyTarget' }, min: 0, max: 3 },
  ]);
});

describe("Jaya's Immolating Inferno: X damage to each of up to three targets", () => {
  const board = (withLegend = true) => {
    const b = scenario({ seats: 3 })
      .define(inferno)
      .define(LEGEND)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(inferno.name);
    if (withLegend) b.battlefield(LEGEND.name);
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'a1' })
      .battlefield(ELVES, { label: 'a2' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('X = 3 costs {3}{R}{R}; three targets across two opponents each take 3', () => {
    const g = board();
    g.act(0).cast(inferno.name, { x: 3, targets: ['a1', 'b1', { player: 2 }], pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 }); // 2/4 takes 3, survives
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('"up to": one target is enough, and a player of the other opponent is hit alone', () => {
    const g = board();
    g.act(0).cast(inferno.name, { x: 2, targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 40);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('no targets at all is a legal cast: nothing is dealt damage', () => {
    const g = board();
    g.act(0).cast(inferno.name, { x: 2, targets: [], pay: true });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('the engine asks for none to three targets of any kind', () => {
    const g = board();
    g.act(0).cast(inferno.name, { x: 1 });
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]).toMatchObject({ min: 0, max: 3 });
  });

  test('four targets are refused', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(inferno.name, {
        x: 1,
        targets: ['a1', 'a2', 'b1', { player: 2 }],
        pay: true,
      }),
    ).toThrow();
  });

  test('the same target twice is refused (ruling 2018-04-27, CR 115.3)', () => {
    const g = board();
    expect(() => g.act(0).cast(inferno.name, { x: 1, targets: ['a1', 'a1'], pay: true })).toThrow();
  });

  test('a legendary sorcery needs a legend: without one it cannot be cast (CR 205.4e)', () => {
    const g = board(false);
    expect(() => g.act(0).cast(inferno.name, { x: 1, targets: ['a1'], pay: true })).toThrow();
  });
});
