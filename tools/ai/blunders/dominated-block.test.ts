// The second block detector of the blunder rate (tools/ai/blunders/dominated-block.ts): a block is 'dominated' when
// another block ends the turn the same except that the agent keeps more. The "agent" is a fixed declaration and
// passes after it. Cards: the engine's SYNTHETIC combat fixtures and Wall of Stone (0/8 defender).

import type { Action, GameState, SeatId } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { block, name, position } from './block-fixtures.ts';
import type { Decide } from './detectors.ts';
import { dominatedBlock } from './dominated-block.ts';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const WALL = 'Wall of Stone';

const passes: Decide = async (_state: GameState, _seat: SeatId): Promise<Action> => ({
  kind: 'pass',
});

test('a chump block with the 1/1 is dominated when the wall blocks the same attacker and nothing dies', async () => {
  const s = position([V1, WALL], [V3], 20);
  const found = await dominatedBlock(s, 0, block(s, [[V1, V3]]), passes);
  expect(found.kind).toBe('dominated');
  expect(found.lost).toEqual([`${V1} left the battlefield`]);
  const better = found.better;
  if (better?.kind !== 'declareBlockers') throw new Error('no better block');
  expect(better.blocks.map((b) => name(s, b.blocker))).toEqual([WALL]);
});

test('taking the damage is dominated when the wall could block for free', async () => {
  const s = position([WALL], [V3], 20);
  const found = await dominatedBlock(s, 0, block(s, []), passes);
  expect(found.kind).toBe('dominated');
  expect(found.lost).toEqual(['3 life']);
});

test('the wall blocking is not dominated', async () => {
  const s = position([V1, WALL], [V3], 20);
  expect((await dominatedBlock(s, 0, block(s, [[WALL, V3]]), passes)).kind).toBe('none-found');
});

test('a chump block is not dominated by a block that kills the attacker: the opponent ends differently', async () => {
  const s = position([V1, V5], [V3], 20);
  expect((await dominatedBlock(s, 0, block(s, [[V1, V3]]), passes)).kind).toBe('none-found');
});

test('a chump block with nothing better to block with is not dominated: it saved life', async () => {
  const s = position([V1], [V3], 20);
  expect((await dominatedBlock(s, 0, block(s, [[V1, V3]]), passes)).kind).toBe('none-found');
});
