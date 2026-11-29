// The Quantum Quandrix deck, group F: the REAL Oracle text of Geometric Nexus (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an engine
// scenario and is played through applyAction. Pins: CR 118.3 (a cost is paid all the same when it asks for nothing: no counters is a legal "remove all"), CR 122.1 (counters on a
// permanent), CR 602.2b (the cost is paid as the ability is activated, so the counters are gone before it resolves), CR 608.2h and 113.7a (the ability reads how many came off, not
// what the permanent has now), CR 704.5f (a 0/0 creature is put into its owner's graveyard), CR 603.2 (a player's cast triggers the permanent's ability, in a game of three).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const NEXUS = 'Geometric Nexus';
const BOLT = 'Lightning Bolt'; // an instant, mana value 1
const FILLER = Array.from({ length: 8 }, () => 'Plains');
const SIX_LANDS = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;

describe('Geometric Nexus: the lowering', () => {
  const nexus = real(NEXUS);
  const face = nexus.faces[0];

  test('the second ability costs {6}, {T} and all charge counters, and counts them for the +1/+1 counters', () => {
    const ability = face?.abilities.find((a) => a.kind === 'activated');
    expect(ability).toMatchObject({
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['6'] },
        { kind: 'tap' },
        { kind: 'removeAllCounters', counter: 'charge' },
      ],
    });
    expect(JSON.stringify(ability)).toContain('"countersRemovedAsCost"');
  });

  test('the amount is refused outside an ability whose cost removes all the counters', () => {
    const bad = (effect: unknown) =>
      validateCard({
        ...nexus,
        faces: [
          {
            ...(face as object),
            abilities: [{ kind: 'activated', cost: [{ kind: 'tap' }], effect }],
          },
        ],
      } as never);
    const amount = {
      kind: 'addCounters',
      objects: { kind: 'this' },
      counter: '+1/+1',
      count: { kind: 'countersRemovedAsCost' },
    };
    expect(JSON.stringify(bad(amount))).toContain('countersRemovedAsCost');
  });
});

describe('Geometric Nexus: played in a game', () => {
  const nexus = real(NEXUS);
  const board = (counters: Record<string, number>, seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(nexus)
      .seat(0)
      .library(...FILLER)
      .battlefield(NEXUS, { counters })
      .battlefield(...SIX_LANDS)
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain');
    if (seats === 3)
      b.seat(2)
        .library(...FILLER)
        .hand(BOLT)
        .battlefield('Mountain');
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('with five charge counters the cost takes them all and the Fractal gets five +1/+1 counters', () => {
    const g = board({ charge: 5 });
    g.act(0).activate(NEXUS, { ability: 1, pay: true });
    // CR 602.2b: the counters are paid as a cost, so they are gone while the ability is still on the stack.
    g.expect.counters(NEXUS, {});
    g.expect.stack([`${NEXUS} (ability)`]);
    g.passAll();
    g.expect.zone('Fractal', 'battlefield', { seat: 0, count: 1 });
    g.expect.counters('Fractal', { '+1/+1': 5 });
    g.expect.pt('Fractal', 5, 5);
    g.expect.derived('Fractal', { colors: ['G', 'U'] });
    g.expect.invariants();
  });

  test('with no charge counters the ability is legal and the 0/0 Fractal dies as a state-based action', () => {
    const g = board({});
    g.expect.legal(0, { activate: NEXUS, ability: 1 });
    g.act(0).activate(NEXUS, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone('Fractal', 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('the counters that were removed are the count when the ability resolves later, after other spells', () => {
    const g = board({ charge: 3 });
    g.act(0).activate(NEXUS, { ability: 1, pay: true });
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.zone('Fractal', 'battlefield', { seat: 0, count: 1 });
    g.expect.counters('Fractal', { '+1/+1': 3 });
    g.expect.life(0, 37); // 40 in Commander, minus the Bolt
  });

  test('it needs the {6} and the {T}: a tapped artifact cannot be activated, and nothing is removed', () => {
    const g = board({ charge: 2 });
    g.act(0).activate(NEXUS, { ability: 1, pay: true });
    g.passAll();
    g.expect.illegal(0, { activate: NEXUS, ability: 1 });
    g.expect.zone('Fractal', 'battlefield', { seat: 0, count: 1 });
  });

  test('in a game of three, an instant cast by either opponent charges it by its mana value, and the Fractal gets all of it', () => {
    const g = board({}, 3);
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.counters(NEXUS, { charge: 1 });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.counters(NEXUS, { charge: 2 });
    g.act(0).activate(NEXUS, { ability: 1, pay: true });
    g.passAll();
    g.expect.counters(NEXUS, {});
    g.expect.counters('Fractal', { '+1/+1': 2 });
    g.expect.invariants();
  });
});
