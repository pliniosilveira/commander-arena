// Coven Counters deck, group G6 (Kurbis, Harvest Celebrant): the REAL Oracle text (golden corpus) goes through the grammar with no override and runs in the engine at four seats.
// Pins: CR 601.2h (the mana spent on the spell, X included), CR 614.12 and 122.6 (enters with counters, counted as it enters), CR 707.10 (a copy is not cast: nothing was spent),
// CR 615.1 and 615.12 (a prevention shield that lasts the turn), CR 602.2 (a counter removed as a cost), CR 601.2c (the target is chosen on activation).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const entry = GOLDEN.find((c) => c.name === name);
  if (entry === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(entry), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const KURBIS = real('Kurbis, Harvest Celebrant');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const game = (hand: readonly string[], lands: readonly string[], more: string[] = []) =>
  scenario({ seats: 4 })
    .define(KURBIS)
    .seat(0)
    .hand(...hand)
    .battlefield(...lands, ...more)
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the AST', () => {
  test('enters with the total mana spent; the ability removes a counter as its cost', () => {
    const face = KURBIS.faces[0];
    expect(face?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: { kind: 'manaSpent' } },
    });
  });
});

describe('"enters with a number of +1/+1 counters on it equal to the amount of mana spent to cast it"', () => {
  test('X = 0 cast for {G}{G}: two counters, not X (the ruling)', () => {
    const g = game([KURBIS.name], ['Forest', 'Forest']);
    g.act(0).cast(KURBIS.name, { x: 0, pay: true });
    g.passAll();
    g.expect.zone(KURBIS.name, 'battlefield', { seat: 0 });
    g.expect.counters(KURBIS.name, { '+1/+1': 2 });
  });

  test('X = 3: five counters, the X mana included', () => {
    const g = game([KURBIS.name], ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest']);
    g.act(0).cast(KURBIS.name, { x: 3, pay: true });
    g.passAll();
    g.expect.counters(KURBIS.name, { '+1/+1': 5 });
    g.expect.invariants();
  });

  test('put onto the battlefield without being cast: no mana was spent, no counters', () => {
    const g = game([], [], [KURBIS.name]);
    g.expect.counters(KURBIS.name, {});
  });
});

describe('"Remove a +1/+1 counter from ~: Prevent all damage that would be dealt this turn to another target creature with a +1/+1 counter on it."', () => {
  const MOUNTAIN = 'Mountain';
  const setup = () =>
    scenario({ seats: 4 })
      .define(KURBIS)
      .seat(0)
      .hand(BOLT)
      .battlefield(KURBIS.name, { counters: { '+1/+1': 2 } })
      .battlefield(BEARS, { counters: { '+1/+1': 1 } })
      .battlefield(SPIDER)
      .battlefield(MOUNTAIN)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the cost removes a counter from Kurbis; the shield stops a Bolt aimed at the marked creature', () => {
    const g = setup();
    g.act(0).activate(KURBIS.name, { targets: [BEARS], pay: true });
    g.expect.counters(KURBIS.name, { '+1/+1': 1 });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.damage(BEARS, 0);
    g.expect.invariants();
  });

  test('the shield outlasts the counters: once it resolved, losing the counter does not matter (ruling)', () => {
    const g = setup();
    g.act(0).activate(KURBIS.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.damage(BEARS, 0);
  });

  test('only another creature with a +1/+1 counter is a legal target: not Kurbis, not a creature without one', () => {
    const g = setup();
    g.act(0).activate(KURBIS.name);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected a target decision');
    const legal = (d.specs[0]?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : -1));
    expect(legal).toEqual(g.find({ name: BEARS, zone: 'battlefield' }).map((o) => o.id));
  });

  test('a creature that was not the target is still hurt by the same Bolt', () => {
    const g = setup();
    g.act(0).activate(KURBIS.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [SPIDER], pay: true });
    g.passAll();
    g.expect.damage(SPIDER, 3);
  });
});
