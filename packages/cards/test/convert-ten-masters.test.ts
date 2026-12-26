// The goad, copy and shuffle cards of the Masters of Evil group. The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played at tables of three seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId, SeatId } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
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

const BEARS = 'Grizzly Bears';
const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];
const LANDS = [
  'Island',
  'Island',
  'Island',
  'Island',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
];

type G = ReturnType<ReturnType<typeof scenario>['build']>;

function table(cards: readonly string[], seats = 3) {
  let s = scenario({ seats });
  for (const name of cards) s = s.define(real(name));
  for (let seat = 0; seat < seats; seat += 1) s.seat(seat as SeatId).library(...LIB);
  return s;
}

const life = (g: G, seat: number) => g.state.seats[seat]?.life;
const zoneNames = (g: G, seat: number, zone: 'library' | 'hand') =>
  (g.state.seats[seat]?.[zone] ?? []).map((id) => nameOf(g, id));
const nameOf = (g: G, id: ObjectId) => {
  const obj = g.state.objects[id];
  const card = obj?.card === null || obj?.card === undefined ? undefined : g.state.cards[obj.card];
  return card === undefined
    ? getView(g.state, 0).battlefield.find((o) => o.id === id)?.name
    : g.state.definitions[card.definition]?.name;
};

describe('Time Reaper', () => {
  test('combat damage returns a face-up exiled card of that player and gains 3', () => {
    const s = table(['Time Reaper']);
    s.seat(0).battlefield('Time Reaper');
    s.seat(1).exile('Lightning Bolt');
    s.seat(2).exile(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Time Reaper', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(life(g, 1)).toBe(36);
    expect(life(g, 0)).toBe(43);
    expect(zoneNames(g, 1, 'library').at(-1)).toBe('Lightning Bolt');
    expect(g.state.exile).toHaveLength(1);
  });

  // CR 406.3: a card exiled face down is not face up, so it is no target.
  test('a card exiled face down is not offered', () => {
    const s = table(['Time Reaper']);
    s.seat(0).battlefield('Time Reaper');
    s.seat(1).exile('Lightning Bolt');
    const g = s.at('precombatMain').build();
    const [id] = g.state.exile;
    (g.state.objects[id as ObjectId] as { exiledFaceDown?: true }).exiledFaceDown = true;
    g.advanceTo('declareAttackers');
    g.act(0).attack('Time Reaper', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(life(g, 0)).toBe(40);
    expect(g.state.exile).toHaveLength(1);
  });
});
