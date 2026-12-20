// "Draw a card if an opponent has cast a blue or black spell this turn. Spells you control can't be countered this turn. You and permanents you control gain hexproof from blue and
// from black until end of turn." (Veil of Summer). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through
// applyAction. Pins: CR 601.2i (the spells cast this turn, with the colors they were cast with, CR 105.2), CR 701.6a and 101.2 (a spell that can't be countered stays on the stack),
// CR 702.11d (hexproof from a color, on a player and on permanents), and the card's rulings: one card at most is drawn, and a counterspell can still target the spell.
// SYNTHETIC Drain Four is the engine's synthetic black sorcery "Target player loses 4 life."; the other helper cards are real fixtures.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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

const VEIL = real('Veil of Summer');
const DRAIN = 'SYNTHETIC Drain Four';

/** Seat 1 is the active player in its main phase; seat 0 holds Veil of Summer and controls Grizzly Bears. */
function board() {
  return scenario({ seats: 2 })
    .define(VEIL)
    .seat(0)
    .hand(VEIL.name, 'Lightning Bolt')
    .library('Swamp', 'Swamp', 'Swamp')
    .battlefield('Forest', 'Mountain')
    .battlefield('Grizzly Bears', { label: 'bears' })
    .seat(1)
    .hand('Divination', 'Lightning Bolt', 'Murder', 'Unsummon', DRAIN, 'Counterspell')
    .library('Swamp', 'Swamp', 'Swamp', 'Swamp')
    .battlefield('Island', 'Island', 'Island', 'Swamp', 'Swamp', 'Mountain')
    .at('precombatMain', { active: 1, turn: 4 })
    .build();
}

type Game = ReturnType<typeof board>;

const handSize = (g: Game, seat: 0 | 1) => g.state.seats[seat]?.hand.length ?? 0;

/** Seat 0 casts Veil of Summer with nothing on the stack (seat 1 passed first) and it resolves. */
function veil(g: Game) {
  g.act(1).pass();
  g.act(0).cast(VEIL.name, { pay: true });
  g.passAll();
}

/** The targets seat 1's spell may choose, once it is on the stack (CR 601.2c). */
function legalTargets(g: Game, card: string): string[] {
  g.act(1).cast({ name: card, seat: 1 });
  const pending = g.state.pending;
  const legal = pending?.kind === 'targets' ? (pending.specs[0]?.legal ?? []) : [];
  return legal.map((t) =>
    t.kind === 'player' ? `player ${t.seat}` : t.kind === 'object' ? t.id : t.kind,
  );
}

describe('Veil of Summer', () => {
  test('the card is valid', () => {
    expect(validateCard(VEIL)).toEqual([]);
  });

  test('after an opponent cast a blue spell this turn, it draws one card', () => {
    const g = board();
    g.act(1).cast('Divination', { pay: true });
    g.passAll();
    const before = handSize(g, 0);
    veil(g);
    // Veil left the hand and one card came in.
    expect(handSize(g, 0)).toBe(before);
    g.expect.invariants();
  });

  test('a red spell is not enough: nothing is drawn', () => {
    const g = board();
    g.act(1).cast({ name: 'Lightning Bolt', seat: 1 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const before = handSize(g, 0);
    veil(g);
    expect(handSize(g, 0)).toBe(before - 1);
  });

  test('blue and black spells of the opponent can not target its controller or the Bears; red ones can', () => {
    const bears = (g: Game) => g.object('bears').id;
    // The Bears are the only creature, so Murder (black) and Unsummon (blue) have no legal target and can't be cast (CR 601.2c).
    let g = board();
    veil(g);
    expect(g.act(1).try.cast({ name: 'Murder', seat: 1 }).ok).toBe(false);
    expect(g.act(1).try.cast({ name: 'Unsummon', seat: 1 }).ok).toBe(false);
    g = board();
    veil(g);
    const drain = legalTargets(g, DRAIN);
    expect(drain).not.toContain('player 0');
    expect(drain).toContain('player 1');
    g = board();
    veil(g);
    const bolt = legalTargets(g, 'Lightning Bolt');
    expect(bolt).toContain(bears(g));
    expect(bolt).toContain('player 0');
  });

  test('before it resolves, the same spells can target them', () => {
    let g = board();
    expect(legalTargets(g, 'Murder')).toContain(g.object('bears').id);
    g = board();
    expect(legalTargets(g, DRAIN)).toContain('player 0');
  });

  test("its controller's spells can't be countered this turn, though a counterspell can still target them", () => {
    const g = board();
    veil(g);
    // Seat 1 has priority after Veil resolved; seat 0 then casts Lightning Bolt at seat 1, and seat 1 answers with Counterspell aimed at it.
    g.act(1).pass();
    g.act(0).cast({ name: 'Lightning Bolt', seat: 0 }, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [{ name: 'Lightning Bolt', seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone('Counterspell', 'graveyard', { seat: 1 });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(37);
    g.expect.invariants();
  });
});
