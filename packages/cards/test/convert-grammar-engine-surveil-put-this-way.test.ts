// "+1: Surveil 1. If you put a noncreature, nonland card into your graveyard this way, put that card into your hand." (Chandra, Chill of Compliance, issue 1144), on a SYNTHETIC
// planeswalker with only that line (the rest of Chandra is built elsewhere). Pins: CR 701.25a (Surveil: the card goes into the graveyard or back on top), CR 608.2c (the second sentence asks
// about the card the surveil put into the graveyard; a card kept on top is not), CR 205.4b (noncreature, nonland: neither card type), CR 606.3 (a loyalty ability).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const WALKER = parsed(
  'SYNTHETIC Surveil Walker',
  'Legendary Planeswalker — Chandra',
  '+1: Surveil 1. If you put a noncreature, nonland card into your graveyard this way, put that card into your hand.',
  { manaCost: '{3}{U}{R}', loyalty: '4', colors: ['U', 'R'] },
);
const FILLER = Array.from({ length: 6 }, () => 'Island');

function board(top: string, seats: 2 | 3 = 2) {
  const b = scenario({ seats }).define(WALKER);
  b.seat(0)
    .library(top, ...FILLER)
    .battlefield(WALKER.name);
  for (let seat = 1; seat < seats; seat++) b.seat(seat).library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).activate(WALKER.name, { ability: 0 });
  g.passAll();
  g.expect.pending('arrangeCards', 0);
  return g;
}

describe('Surveil 1, then a noncreature, nonland card put into the graveyard this way goes to the hand', () => {
  test('an instant put into the graveyard goes to the hand', () => {
    const g = board('Lightning Bolt');
    g.act(0).arrange({ top: [], other: ['Lightning Bolt'] });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0, count: 0 });
    expect(g.object({ name: WALKER.name, zone: 'battlefield' }).counters.loyalty).toBe(5);
    g.expect.invariants();
  });

  test('a creature card stays in the graveyard', () => {
    const g = board('Grizzly Bears');
    g.act(0).arrange({ top: [], other: ['Grizzly Bears'] });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 0 });
  });

  test('a land card stays in the graveyard', () => {
    const g = board('Mountain');
    g.act(0).arrange({ top: [], other: ['Mountain'] });
    g.expect.zone('Mountain', 'graveyard', { seat: 0, count: 1 });
    g.expect.zone('Mountain', 'hand', { seat: 0, count: 0 });
  });

  test('a card kept on top of the library stays there', () => {
    const g = board('Lightning Bolt', 3);
    g.act(0).arrange({ top: ['Lightning Bolt'] });
    g.expect.zone('Lightning Bolt', 'library', { seat: 0, count: 1 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0, count: 0 });
    g.expect.invariants();
  });
});

describe('the condition is read only right after a surveil', () => {
  test('after a draw it is not read', () => {
    const r = parseOnly(
      spellCard(
        'SYNTHETIC Not After Draw',
        'Draw a card. If you put a noncreature, nonland card into your graveyard this way, put that card into your hand.',
      ),
    );
    expect(r.support.status).toBe('unsupported');
  });
});
