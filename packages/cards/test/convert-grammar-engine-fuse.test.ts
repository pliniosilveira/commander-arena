// Fuse (CR 702.102a) on the real split card Wear // Tear, imported from the golden corpus and played through the
// engine: the keyword is read, either half is cast alone, and both halves are cast together from the hand, each
// destroying its own target.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};
const wear = load('Wear // Tear');

test('both halves carry the Fuse keyword', () => {
  expect(wear.layout).toBe('split');
  for (const face of wear.faces) {
    expect(face.abilities).toEqual([{ kind: 'keyword', keyword: { kind: 'fuse' } }]);
  }
});

test('cast fused, Wear destroys the artifact and Tear the enchantment', () => {
  const g = scenario()
    .define(wear)
    .seat(0)
    .hand(wear.name)
    .battlefield('Mountain', 'Mountain', 'Plains')
    .seat(1)
    .battlefield('Sol Ring', { label: 'ring' })
    .battlefield('SYNTHETIC Altar', { label: 'altar' })
    .build();
  g.expect.legal(0, { cast: wear.name, fused: true });
  g.act(0).cast(wear.name, { fused: true, targets: ['ring', 'altar'], pay: true });
  g.passAll();
  g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
  g.expect.zone('SYNTHETIC Altar', 'graveyard', { seat: 1 });
  g.expect.zone(wear.name, 'graveyard', { seat: 0 });
  g.expect.invariants();
});

test('without an enchantment to target only the halves are offered, not both together', () => {
  const g = scenario()
    .define(wear)
    .seat(0)
    .hand(wear.name)
    .battlefield('Mountain', 'Mountain', 'Plains')
    .seat(1)
    .battlefield('Sol Ring')
    .build();
  g.expect.illegal(0, { cast: wear.name, fused: true });
  g.expect.legal(0, { cast: wear.name, face: 0 });
});
