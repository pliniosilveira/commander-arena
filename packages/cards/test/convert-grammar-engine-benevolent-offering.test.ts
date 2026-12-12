// Benevolent Offering (deck support issue 178), the REAL card of the golden corpus played in a game of three seats. Pins: CR 102.2 and 608.2d (choose an opponent, each choice its own),
// CR 111.2 (the player who creates a token owns it), CR 109.4 (a player's creatures), CR 119.1 (life gain), CR 608.2c (the second sentence counts the tokens the first made).
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const card = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Benevolent Offering');
if (card === undefined) throw new Error('Benevolent Offering is not in the golden corpus');
const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
const OFFERING = imported.definition;

describe('the card is supported', () => {
  test('with nothing unread', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
  });
});

const board = () =>
  scenario({ seats: 3 })
    .define(OFFERING)
    .seat(0)
    .hand(OFFERING.name)
    .battlefield('Plains', { count: 4 })
    .battlefield('Grizzly Bears')
    .seat(1)
    .battlefield('Grizzly Bears', { count: 2 })
    .seat(2)
    .battlefield('Grizzly Bears', { count: 3 })
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

const spirits = (g: ReturnType<typeof board>, seat: 0 | 1 | 2) =>
  g.find({ name: 'Spirit', zone: 'battlefield', seat }).length;

describe('playing it with 3 seats', () => {
  test('each choice is its own: the tokens go to the first chosen opponent, the life to the second', () => {
    const g = board();
    g.act(0).cast(OFFERING.name, { pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', purpose: 'playerChoice' });
    g.act(0).chooseOption('seat:1');
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', purpose: 'playerChoice' });
    g.act(0).chooseOption('seat:2');
    expect(spirits(g, 0)).toBe(3);
    expect(spirits(g, 1)).toBe(3);
    expect(spirits(g, 2)).toBe(0);
    // Seat 0 has one Bears and three Spirits: 4 creatures, 8 life. Seat 2 has three Bears: 6 life. Seat 1, not chosen the second time, gains nothing.
    g.expect.life(0, 48);
    g.expect.life(1, 40);
    g.expect.life(2, 46);
    g.expect.invariants();
  });

  test('the same opponent twice gets the tokens and counts the Spirits he now has', () => {
    const g = board();
    g.act(0).cast(OFFERING.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    g.act(0).chooseOption('seat:1');
    // Seat 1: two Bears and three Spirits, 5 creatures, 10 life.
    g.expect.life(0, 48);
    g.expect.life(1, 50);
    g.expect.life(2, 40);
  });
});
