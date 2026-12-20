// "Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card." (Torment of Hailfire). The REAL
// Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 608.2c (the process is done X times), CR
// 118.12a (each opponent may stop the loss by paying one of the two costs), CR 701.21a and 701.9a (the sacrifice and the discard, the opponent's choice), CR 101.4 (the opponents in turn
// order), and the rulings: with X of 0 nothing happens, and an opponent may always choose to lose the life.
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

const TORMENT = real('Torment of Hailfire');

/** Seat 0 casts Torment; each opponent has Grizzly Bears, a Forest and two cards in hand. */
function board(seats = 2) {
  let b = scenario({ seats })
    .define(TORMENT)
    .seat(0)
    .hand(TORMENT.name)
    .library('Swamp', 'Swamp')
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2)
      .hand('Lightning Bolt', 'Mountain')
      .library('Swamp', 'Swamp')
      .battlefield('Forest')
      .battlefield('Grizzly Bears', { label: `bears${s}` });
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

type Game = ReturnType<typeof board>;

/** The seat asked now, and what about. */
const asked = (g: Game) => {
  const p = g.state.pending;
  return p === null || p === undefined ? 'none' : `${p.kind}@${p.seat}`;
};

describe('Torment of Hailfire', () => {
  test('the card is valid', () => {
    expect(validateCard(TORMENT)).toEqual([]);
  });

  test('X = 3: the opponent loses life, sacrifices the Bears, then discards, each time their choice', () => {
    const g = board();
    g.act(0).cast(TORMENT.name, { x: 3, pay: true });
    g.passAll();
    // 1st time: the opponent declines the sacrifice and the discard: 3 life.
    expect(asked(g)).toBe('confirmOptional@1');
    g.act(1).decline();
    expect(asked(g)).toBe('confirmOptional@1');
    g.act(1).decline();
    expect(g.state.seats[1]?.life).toBe(37);
    // 2nd time: the sacrifice (only the Bears are a nonland permanent).
    expect(asked(g)).toBe('confirmOptional@1');
    g.act(1).accept();
    expect(g.object('bears1').zone).toBe('graveyard');
    // 3rd time: no nonland permanent is left, so only the discard is asked (CR 118.3).
    expect(asked(g)).toBe('confirmOptional@1');
    g.act(1).accept();
    g.act(1).chooseCards({ name: 'Mountain', seat: 1, zone: 'hand' });
    expect(g.state.seats[1]?.life).toBe(37);
    expect(g.state.seats[1]?.hand.length).toBe(1);
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.invariants();
  });

  test('X = 0 does nothing', () => {
    const g = board();
    g.act(0).cast(TORMENT.name, { x: 0, pay: true });
    g.passAll();
    expect(asked(g)).not.toBe('confirmOptional@1');
    expect(g.state.seats[1]?.life).toBe(40);
  });

  test('with two opponents each answers for themselves, in turn order, each time', () => {
    const g = board(3);
    g.act(0).cast(TORMENT.name, { x: 1, pay: true });
    g.passAll();
    expect(asked(g)).toBe('confirmOptional@1');
    g.act(1).decline();
    g.act(1).decline();
    expect(asked(g)).toBe('confirmOptional@2');
    g.act(2).accept();
    expect(g.state.seats[1]?.life).toBe(37);
    expect(g.state.seats[2]?.life).toBe(40);
    expect(g.object('bears2').zone).toBe('graveyard');
  });
});
