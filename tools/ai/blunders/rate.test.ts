// tools/ai/blunders/rate.ts: positions are collected from games, each agent is asked the same position, and the table
// counts what the detectors prove. The games are a short one of the hidden test decks (fixtures, some cards SYNTHETIC);
// the judged position is built with the engine's SYNTHETIC combat cards.

import { type Agent, CasualAgent } from '@commander-arena/ai';
import type { GameState } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { deckFor, preconById } from '../../../apps/web/src/game/precons.ts';
import {
  collectPositions,
  formatCases,
  formatRates,
  judge,
  otherDeals,
  type Position,
  type Row,
} from './rate.ts';

const V3 = 'SYNTHETIC Vanilla 3/3';

/** Seat 0 with two 3/3 against an empty board at 5 life: attacking with both wins. */
function winOnBoard(): Position {
  const g = scenario()
    .seat(0)
    .battlefield(V3, V3)
    .library('Island', { count: 10 })
    .seat(1)
    .life(5)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return { kind: 'attack', label: 'test', state: g.state, seat: 0 };
}

/** An agent that attacks with every creature it may, or with none. */
const attacker = (all: boolean): Agent => ({
  name: all ? 'all' : 'none',
  decide: async (_view, d) => {
    if (d.kind !== 'declareAttackers') return { kind: 'pass' };
    const attacks = d.candidates.flatMap((c) =>
      all && c.targets[0] !== undefined ? [{ attacker: c.attacker, target: c.targets[0] }] : [],
    );
    return { kind: 'declareAttackers', attacks };
  },
});

test('the same position judges two agents: one takes the win, one misses it', async () => {
  const position = winOnBoard();
  const all = await judge(position, { label: 'all', create: () => attacker(true) });
  const none = await judge(position, { label: 'none', create: () => attacker(false) });
  expect(all).toMatchObject({ lethal: 'taken', suicide: 'safe', waste: 'none' });
  expect(none).toMatchObject({ lethal: 'missed', suicide: 'no-attack' });
  expect(none.proof).toContain('wins:');

  const table = formatRates(['all', 'none'], [[all], [none]]);
  expect(table).toMatch(/positions with a proven win\s+1\s+1/);
  expect(table).toMatch(/WIN MISSED\s+0\s+1/);
  const cases = formatCases(['all', 'none'], [position], [[all], [none]]);
  expect(cases).toContain('test, seat 0');
  expect(cases).toContain('none: ');
});

test('an answer the engine refuses is an agent error, not a verdict', async () => {
  const refused: Agent = { name: 'pass', decide: async () => ({ kind: 'pass' }) };
  const row = await judge(winOnBoard(), { label: 'pass', create: () => refused });
  expect(row).toMatchObject({ lethal: 'error', suicide: 'error' });
});

test('a position without a proven blunder is not listed, even when the agents differ', () => {
  const row: Row = { summary: 'attack', lethal: 'none', suicide: 'safe', waste: 'none' };
  const other: Row = {
    summary: 'no attack',
    lethal: 'none',
    suicide: 'no-attack',
    waste: 'no-attack',
  };
  expect(formatCases(['a', 'b'], [winOnBoard()], [[row], [other]])).toBe('');
});

test('the positions of a game are its attacks with a creature to attack with, and its plays', async () => {
  const deck = deckFor(preconById('white-knights'));
  const positions = await collectPositions({
    decks: [deck],
    player: { label: 'casual', create: (seed) => new CasualAgent({ seed }) },
    games: 1,
    seed: 21,
    limits: { maxTurns: 8, maxActions: 3000 },
  });
  expect(positions.length).toBeGreaterThan(0);
  expect(positions.some((p) => p.kind === 'play')).toBe(true);
  for (const p of positions) {
    const d = p.state.pending;
    expect(d?.kind).toBe(
      p.kind === 'attack'
        ? 'declareAttackers'
        : p.kind === 'block'
          ? 'declareBlockers'
          : 'priority',
    );
    expect(d?.seat).toBe(p.seat);
    if (d?.kind === 'declareAttackers') expect(d.candidates.length).toBeGreaterThan(0);
  }
  // The same arguments give the same positions.
  const again = await collectPositions({
    decks: [deck],
    player: { label: 'casual', create: (seed) => new CasualAgent({ seed }) },
    games: 1,
    seed: 21,
    limits: { maxTurns: 8, maxActions: 3000 },
  });
  expect(again.map((p) => p.label)).toEqual(positions.map((p) => p.label));
});

test('the other deals keep what the seat sees and deal the cards it cannot see again', () => {
  const state = scenario()
    .seat(0)
    .battlefield('SYNTHETIC Vanilla 3/3')
    .hand('Forest')
    .library('Island')
    .library('Mountain', { count: 30 })
    .seat(1)
    .library('Island', { count: 10 })
    .build().state;
  const top = (s: GameState) => {
    const id = s.seats[0]?.library[0];
    return id === undefined ? undefined : s.objects[id]?.card;
  };
  const deals = otherDeals(state, 0);
  expect(deals).toHaveLength(2);
  for (const deal of deals) {
    expect(deal.battlefield).toEqual(state.battlefield);
    expect(deal.seats[0]?.hand).toEqual(state.seats[0]?.hand);
    expect(deal.seats[0]?.library).toHaveLength(31);
  }
  // One Island among 31 cards: it is not on top in both deals.
  expect(deals.every((deal) => top(deal) === top(state))).toBe(false);
});
