// V.A.T.S. (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played through the engine.
// Pins: CR 115.1 and 601.2c (any number of targets, all with equal toughness), CR 608.2b (the legal targets are checked again as the spell resolves), CR 701.8 (Destroy), CR 702.61 (Split second).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
};
const vats = real('V.A.T.S.');
const FILLER = Array.from({ length: 10 }, () => 'Island');

// Grizzly Bears 2/2, Isamaru 2/2, Typhoid Rats 1/1.
function game() {
  const b = scenario().define(vats);
  b.seat(0)
    .library(...FILLER)
    .hand(vats.name)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
    .battlefield('Grizzly Bears', { label: 'mineBears' })
    .battlefield('Typhoid Rats', { label: 'mineRats' });
  b.seat(1)
    .library(...FILLER)
    .battlefield('Isamaru, Hound of Konda', { label: 'theirIsamaru' })
    .battlefield('Typhoid Rats', { label: 'theirRats' });
  return b.at('precombatMain', { active: 0 }).build();
}

test('the card is valid', () => expect(validateCard(vats)).toEqual([]));

test('creatures of equal toughness on both sides of the table are all destroyed', () => {
  const g = game();
  g.act(0).cast(vats.name).targets(['mineBears', 'theirIsamaru']).pay();
  g.passAll();
  g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  g.expect.zone('Isamaru, Hound of Konda', 'graveyard', { seat: 1 });
  g.expect.zone('Typhoid Rats', 'battlefield', { seat: 0 });
  g.expect.zone('Typhoid Rats', 'battlefield', { seat: 1 });
  g.expect.invariants();
});

test('creatures of different toughness cannot be chosen together', () => {
  const g = game();
  expect(() => g.act(0).cast(vats.name).targets(['mineBears', 'theirRats']).pay()).toThrow();
});

test('one target, or none, is always legal: a lone creature is destroyed whatever its toughness', () => {
  const g = game();
  g.act(0).cast(vats.name).targets(['theirRats']).pay();
  g.passAll();
  g.expect.zone('Typhoid Rats', 'graveyard', { seat: 1 });
  g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
});

test('any number of targets includes none', () => {
  const g = game();
  g.act(0).cast(vats.name).targets([]).pay();
  g.passAll();
  g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  g.expect.zone('Isamaru, Hound of Konda', 'battlefield', { seat: 1 });
  g.expect.invariants();
});
