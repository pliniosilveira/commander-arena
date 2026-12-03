// "Discover X, where X is ..." read through the grammar and played through applyAction (issue 137, Dinosaur Egg and Pantlaza). SYNTHETIC cards only:
// the wording is that of the real cards with the names replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // {1}{G}, 2/2
const ANGEL = 'Serra Angel'; // {3}{W}{W}
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('"When ~ dies, you may discover X, where X is its toughness." (CR 701.57a, 107.3c, 113.7a)', () => {
  const egg = (toughness: string) =>
    parsed(
      `SYNTHETIC Parsed Egg ${toughness}`,
      'Creature — Dinosaur Egg',
      'When ~ dies, you may discover X, where X is its toughness.',
      { manaCost: '{1}{G}', power: '0', toughness, colors: ['G'] },
    );

  function dying(card: ReturnType<typeof egg>, library: readonly string[]) {
    const g = scenario()
      .seat(0)
      .define(card)
      .library(...library)
      .battlefield(card.name, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(BOLT, { targets: [card.name], pay: true });
    g.passAll();
    return g;
  }

  test('toughness 3: X is 3, so the Angel (5) is passed over and the Bears (2) are cast free', () => {
    const g = dying(egg('3'), ['Mountain', ANGEL, BEARS, 'Mountain']);
    g.act(0).accept(); // "you may discover"
    g.act(0).accept(); // cast the card found
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declined: the card found goes into my hand', () => {
    const g = dying(egg('3'), [BEARS, 'Mountain']);
    g.act(0).accept();
    g.act(0).decline();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('toughness 1: X is 1 and the Bears (2) are too expensive, so nothing is found', () => {
    const g = dying(egg('1'), ['Mountain', BEARS, 'Mountain']);
    g.act(0).accept();
    expect(g.state.exile).toHaveLength(0); // the cards exiled went to the bottom of the library
    g.expect.zone(BEARS, 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('"Whenever ~ or another Dinosaur you control enters, you may discover X, where X is that creature\'s toughness. Do this only once each turn."', () => {
  const lord = parsed(
    'SYNTHETIC Parsed Dino Lord',
    'Legendary Creature — Dinosaur',
    "Whenever ~ or another Dinosaur you control enters, you may discover X, where X is that creature's toughness. Do this only once each turn.",
    { manaCost: '{2}{G}', power: '4', toughness: '4', colors: ['G'] },
  );
  const dino = parsed('SYNTHETIC Parsed Dino', 'Creature — Dinosaur', '', {
    manaCost: '{G}',
    power: '1',
    toughness: '3',
    colors: ['G'],
  });

  test("X is the entering creature's toughness (3, not the lord's 4), and it works once a turn", () => {
    const g = scenario()
      .seat(0)
      .define(lord)
      .define(dino)
      .library(ANGEL, BEARS, 'Mountain', 'Mountain', ...FILLER)
      .hand(dino.name, dino.name)
      .battlefield(lord.name, 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(`${dino.name}[0]`, { pay: true });
    g.passAll();
    g.act(0).accept(); // "you may discover"
    g.act(0).accept(); // cast the card found
    // Toughness 3: the Angel (5) is exiled and goes to the bottom, the Bears are cast.
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    // The second Dinosaur of the turn does not trigger the ability again.
    g.act(0).cast(dino.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('mayOptional');
    g.expect.invariants();
  });
});
