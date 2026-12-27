// Ranks 2,500 to 3,000, group 5: the computer players play boards with the new cards (real card text from the golden corpus) and are never offered an illegal answer.
import { readFileSync } from 'node:fs';
import { AGENT_FACTORIES, type AgentKind } from '@commander-arena/ai';
import { fromGoldenCard, importCard, parseGolden } from '@commander-arena/cards';
import {
  applyAction,
  type CardDefinition,
  checkInvariants,
  getView,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';

const NAMES = [
  'Beacon of Immortality',
  'Fangs of Kalonia',
  'Iron Spider, Stark Upgrade',
  "Teferi's Time Twist",
  'Folio of Fancies',
  "Lich-Knights' Conquest",
  'Gisa, Glorious Resurrector',
  'Appa, Steadfast Guardian',
  'The Jolly Balloon Man',
  "Ugin's Labyrinth",
  'Wrenn and Realmbreaker',
  'Ultima, Origin of Oblivion',
  "Tishana's Tidebinder",
  'The Legend of Kyoshi // Avatar Kyoshi',
] as const;

const GOLDEN = parseGolden(
  readFileSync(
    new URL('../../packages/cards/test/fixtures/corpus/golden.jsonl', import.meta.url),
    'utf8',
  ),
);

function real(prefix: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name.startsWith(prefix));
  if (card === undefined) throw new Error(`${prefix} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card));
  expect(imported.support.status, prefix).toBe('supported');
  return imported.definition;
}

const CARDS = NAMES.map((n) => real(n));
const LANDS = ['Forest', 'Island', 'Swamp', 'Plains', 'Mountain'];

async function play(kind: AgentKind, seed: number): Promise<void> {
  let b = scenario({ seats: 3, seed });
  for (const card of CARDS) b = b.define(card);
  for (let seat = 0; seat < 3; seat += 1) {
    const mine = CARDS.filter((_, i) => i % 3 === (seat + seed) % 3).map((c) => c.name);
    b = b
      .seat(seat)
      .library(...LANDS, ...LANDS, ...mine)
      .hand(...mine)
      .graveyard('Forest')
      .battlefield(...LANDS, ...LANDS);
  }
  let state = b.at('precombatMain', { active: 0, priority: 0 }).build().state;
  const agents = [0, 1, 2].map((s) => AGENT_FACTORIES[kind].create(seed + s));
  for (let n = 0; n < 250 && state.result === null; n += 1) {
    const pending = state.pending;
    if (pending === null) throw new Error('no pending decision');
    const view = getView(state, pending.seat);
    const agent = agents[pending.seat];
    if (view.pending === null || agent === undefined) throw new Error('no decision to make');
    const action = await agent.decide(view, view.pending, { now: () => 0, budgetMs: 200 });
    const r = applyAction(state, pending.seat, action);
    if (!r.ok) throw new Error(`rejected ${JSON.stringify(action)}: ${r.error}`);
    state = r.state;
    expect(checkInvariants(state)).toEqual([]);
  }
  for (const agent of agents) expect(agent.fallbacks ?? []).toEqual([]);
}

describe('the computer players with the group 5 cards', () => {
  test.each(['random', 'casual', 'heuristic'] as const)(
    '%s',
    async (kind) => {
      for (let seed = 1; seed <= (kind === 'heuristic' ? 1 : 3); seed += 1) await play(kind, seed);
    },
    60_000,
  );
});
