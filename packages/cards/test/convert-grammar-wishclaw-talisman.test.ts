// "This artifact enters with three wish counters on it. {1}, {T}, Remove a wish counter from this artifact: Search your library for a card, put it into your hand, then shuffle. An opponent
// gains control of this artifact. Activate only during your turn." (Wishclaw Talisman). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no
// override and is played through applyAction. Pins: CR 608.2d (the opponent is chosen as the ability resolves, not targeted), CR 613.1b and 611.2a (a control change with no duration),
// CR 602.5b (an "activate only" restriction), and the card's rulings: with no wish counter the ability can't be activated, and the new controller may activate it on their own turn.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const WISHCLAW = real('Wishclaw Talisman');

/** Seat 0 controls Wishclaw Talisman with `wishes` counters; each seat has a Swamp and a library with one Lightning Bolt. */
function board(wishes: number, active: 0 | 1 = 0, seats = 2) {
  let b = scenario({ seats })
    .define(WISHCLAW)
    .seat(0)
    .library('Swamp', 'Swamp', 'Lightning Bolt', 'Swamp')
    .battlefield(WISHCLAW.name, {
      label: 'wishclaw',
      ...(wishes > 0 ? { counters: { wish: wishes } } : {}),
    })
    .battlefield('Swamp');
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2)
      .library('Swamp', 'Lightning Bolt', 'Swamp')
      .battlefield('Swamp');
  }
  return b.at('precombatMain', { active, turn: active === 0 ? 3 : 4 }).build();
}

const holder = (g: ReturnType<typeof board>) =>
  getView(g.state, 0).battlefield.find((o) => o.id === g.object('wishclaw').id)?.controller;

describe('Wishclaw Talisman: tutor a card, then an opponent gains control of it', () => {
  test('the card is valid', () => {
    expect(validateCard(WISHCLAW)).toEqual([]);
  });

  test("on its controller's turn: the card goes to the hand and the only opponent takes the Talisman", () => {
    const g = board(3);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).activate(WISHCLAW.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Lightning Bolt', seat: 0, zone: 'library' });
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    expect(holder(g)).toBe(1);
    g.expect.counters('wishclaw', { wish: 2 });
    g.expect.invariants();
  });

  test("it can not be activated on an opponent's turn, nor without a wish counter", () => {
    const theirs = board(3, 1);
    // Seat 0 has priority once the active player passes (CR 117.3d); the restriction, not priority, is what stops it.
    theirs.act(1).pass();
    expect(theirs.state.pending?.seat).toBe(0);
    expect(g0Try(theirs)).toBe(false);
    expect(g0Try(board(0, 0))).toBe(false);
    expect(g0Try(board(1, 0))).toBe(true);
  });

  test('with two opponents its controller chooses which one takes it', () => {
    const g = board(3, 0, 3);
    g.act(0).activate(WISHCLAW.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Lightning Bolt', seat: 0, zone: 'library' });
    const pending = g.state.pending;
    expect(pending?.kind === 'chooseOption' ? pending.options : []).toEqual(['seat:1', 'seat:2']);
    g.act(0).chooseOption('seat:2');
    expect(holder(g)).toBe(2);
  });
});

function g0Try(g: ReturnType<typeof board>): boolean {
  return g.act(0).try.activate(WISHCLAW.name).ok;
}
