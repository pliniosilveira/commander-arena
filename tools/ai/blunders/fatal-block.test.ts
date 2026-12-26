// The block detector of the blunder rate (tools/ai/blunders/fatal-block.ts): a block is 'fatal' when the agent
// loses in this combat with it and another block survives the combat. Each verdict is proven by playing the combat
// through the engine. The "agent" is a fixed declaration, so the cases test the detector and never the
// HeuristicAgent. Cards: the engine's SYNTHETIC combat fixtures.

import { expect, test } from 'vitest';
import { block, name, position } from './block-fixtures.ts';
import { fatalBlock } from './fatal-block.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const PINGER = 'SYNTHETIC Pinger'; // 1/1, {T}: deals 1 damage to any target

test('blocking the small attacker and dying to the big one is fatal: blocking the big one survives', () => {
  const s = position([V5], [V3, V1]);
  const found = fatalBlock(s, 0, block(s, [[V5, V1]]));
  expect(found.kind).toBe('fatal');
  const saving = found.saving;
  if (saving?.kind !== 'declareBlockers') throw new Error('no saving block');
  expect(saving.blocks.map((b) => name(s, b.attacker))).toEqual([V3]);
});

test('blocking the big attacker survives', () => {
  const s = position([V5], [V3, V1]);
  expect(fatalBlock(s, 0, block(s, [[V5, V3]])).kind).toBe('survives');
});

test('not blocking at all is fatal when a chump block survives', () => {
  const s = position([V1], [V3]);
  expect(fatalBlock(s, 0, block(s, [])).kind).toBe('fatal');
});

test('a combat no block survives is doomed, not a blunder', () => {
  const s = position([V5], [V3, V3]);
  expect(fatalBlock(s, 0, block(s, [[V5, V3]])).kind).toBe('doomed');
});

test('a block that looks fatal is not proven while the agent has an ability to use', () => {
  // The Pinger could still change the combat, so nothing is proven about the block.
  const s = position([V5, PINGER], [V3, V1]);
  expect(fatalBlock(s, 0, block(s, [[V5, V1]])).kind).toBe('no-kill-found');
});
