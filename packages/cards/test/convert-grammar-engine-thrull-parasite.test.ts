// Thrull Parasite: the REAL Oracle text of the golden corpus ("{T}, Pay 2 life: Remove a counter from target nonland permanent.") goes through the grammar with no override and is played
// through applyAction. Pins: CR 122.1 (Counters: the controller chooses the kind as the ability resolves, ruling 2013-01-24), CR 608.2d (the choice at resolution), CR 118.3 (life paid as
// a cost), CR 101.4 (more than one opponent: the target may belong to any of them).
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
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const parasite = real('Thrull Parasite');
const BEARS = 'Grizzly Bears';

function board(seats: 2 | 3 = 2) {
  const b = scenario({ seats })
    .define(parasite)
    .seat(0)
    .life(20)
    .battlefield(parasite.name, { label: 'thrull' })
    .seat(1)
    .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 2, flying: 1 } })
    .battlefield('Sol Ring', { label: 'ring', counters: { charge: 1 } })
    .battlefield('Forest', { label: 'forest', counters: { charge: 1 } });
  return (
    seats === 3
      ? b.seat(2).battlefield('Llanowar Elves', { label: 'stone', counters: { charge: 2 } })
      : b
  )
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Thrull Parasite: remove a counter from target nonland permanent', () => {
  test('the controller pays 2 life, then chooses the kind of counter as it resolves (CR 122.1, 608.2d)', () => {
    const g = board();
    g.act(0).activate(parasite.name, { targets: ['bears'] });
    g.expect.life(0, 18);
    g.passAll();
    expect(g.state.pending).toMatchObject({
      kind: 'chooseOption',
      seat: 0,
      purpose: 'resolvingCounterKind',
    });
    g.act(0).chooseOption('flying');
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('only one counter of the kind comes off, not all of them', () => {
    const g = board();
    g.act(0).activate(parasite.name, { targets: ['bears'] });
    g.passAll();
    g.act(0).chooseOption('+1/+1');
    g.expect.counters('bears', { '+1/+1': 1, flying: 1 });
    g.expect.invariants();
  });

  test('a permanent with a single kind of counter is not asked (CR 608.2d)', () => {
    const g = board();
    g.act(0).activate(parasite.name, { targets: ['ring'] });
    g.passAll();
    g.expect.counters('ring', {});
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });

  test('a permanent with no counter loses none and nothing is asked', () => {
    const g = board();
    g.act(0).activate(parasite.name, { targets: ['thrull'] });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.counters('thrull', {});
    g.expect.invariants();
  });

  test('a land is not a legal target (nonland permanent)', () => {
    const g = board();
    expect(() => g.act(0).activate(parasite.name, { targets: ['forest'] })).toThrow();
  });

  test('with three seats the target may belong to either opponent', () => {
    const g = board(3);
    g.act(0).activate(parasite.name, { targets: ['stone'] });
    g.passAll();
    g.expect.counters('stone', { charge: 1 });
    g.expect.counters('bears', { '+1/+1': 2, flying: 1 });
    g.expect.invariants();
  });
});
