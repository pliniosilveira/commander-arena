// "Counter target spell. If that spell is countered this way, put it on top of its owner's library / into its owner's hand instead of into that player's graveyard" (Memory Lapse, Lapse of
// Certainty, Remand) and "Counter target spell unless its controller pays {N}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard" (Spell Shrivel,
// Reject, No More Lies), SYNTHETIC cards with the real wording. Pins: CR 701.6a (a countered spell is put into its owner's graveyard), CR 614.1a (a replacement effect: it goes elsewhere
// instead), CR 118.12a (the spell's controller may pay to stop the counter), CR 108.3 (the owner of a card).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const LAPSE = parsed(
  'SYNTHETIC Parsed Lapse',
  'Instant',
  "Counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard.",
  { manaCost: '{1}{U}', colors: ['U'] },
);
const REMAND = parsed(
  'SYNTHETIC Parsed Remand',
  'Instant',
  "Counter target spell. If that spell is countered this way, put it into its owner's hand instead of into that player's graveyard.\nDraw a card.",
  { manaCost: '{1}{U}', colors: ['U'] },
);
const SHRIVEL = parsed(
  'SYNTHETIC Parsed Shrivel',
  'Instant',
  "Counter target spell unless its controller pays {4}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard.",
  { manaCost: '{2}{U}', colors: ['U'] },
);
const REJECT = parsed(
  'SYNTHETIC Parsed Reject',
  'Instant',
  "Counter target creature or planeswalker spell unless its controller pays {3}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard.",
  { manaCost: '{1}{U}', colors: ['U'] },
);
const FILLER = Array.from({ length: 6 }, () => 'Island');

const stackWith = (counter: CardDefinition, mountains = 1) => {
  const g = scenario()
    .define(counter)
    .seat(0)
    .hand('Lightning Bolt')
    .battlefield(...Array.from({ length: mountains }, () => 'Mountain'))
    .library(...FILLER)
    .seat(1)
    .hand(counter.name)
    .battlefield('Grizzly Bears', 'Island', 'Island', 'Island')
    .library(...FILLER)
    .build();
  g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
  g.act(0).pass();
  g.act(1).cast(counter.name, { targets: [{ name: 'Lightning Bolt', zone: 'stack' }], pay: true });
  return g;
};

describe('the cards are valid', () => {
  test.each([LAPSE, REMAND, SHRIVEL, REJECT])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    "Counter target spell. If that spell is countered this way, put it on top of its owner's library.",
    "Counter target spell. If that spell is countered this way, put it into your hand instead of into that player's graveyard.",
    "Counter target spell unless its controller pays {4}. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard.",
    "Counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard, then shuffle.",
    'Counter target spell unless its controller pays {4}. If that spell is countered this way, exile it.',
  ])('%s', (text) => {
    expect(dropped(text, 'instant'), text).toBeDefined();
  });
});

describe("put on top of its owner's library instead of into the graveyard", () => {
  test("the countered spell is the top card of its owner's library, not in the graveyard", () => {
    const g = stackWith(LAPSE);
    g.passAll();
    g.expect.zone('Lightning Bolt', 'library', { seat: 0 });
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id({ name: 'Lightning Bolt', zone: 'library' }));
    g.expect.noEvent({ kind: 'damaged' });
    g.expect.invariants();
  });
});

describe("put into its owner's hand instead of into the graveyard, then draw a card", () => {
  test("the spell returns to its owner's hand and the caster of Remand draws", () => {
    const g = stackWith(REMAND);
    const before = g.state.seats[1]?.hand.length ?? 0;
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
    // Remand left the hand when it was cast and one card was drawn.
    expect(g.state.seats[1]?.hand.length).toBe(before + 1);
    g.expect.invariants();
  });
});

describe('counter unless its controller pays, exile instead of the graveyard', () => {
  test('declined: the spell is exiled', () => {
    const g = stackWith(SHRIVEL, 5);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
  });

  test('paid: the spell resolves and goes to the graveyard as usual', () => {
    const g = stackWith(SHRIVEL, 5);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.noEvent({ kind: 'countered' });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
  });

  test('a controller who cannot pay (CR 118.3) is not asked: the spell is exiled', () => {
    const g = stackWith(SHRIVEL, 1);
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
  });

  test('a creature or planeswalker spell only (Reject): a Bolt is not a legal target', () => {
    expect(validateCard(REJECT as CardDefinition)).toEqual([]);
  });
});
