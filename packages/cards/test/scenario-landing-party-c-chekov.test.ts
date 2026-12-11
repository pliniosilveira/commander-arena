// Landing Party deck, group C: Pavel Chekov, First Posting, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand
// and put all other cards revealed this way on the bottom of your library in a random order."
// Pins: CR 614.1a (optional replacement of each draw), CR 121.1 (a replaced draw is not a draw), CR 701.20 (reveal), CR 401.4 (the bottom of the library, no choice of order). Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CHEKOV = real('Pavel Chekov, First Posting');
const STUDY = parsed('SYNTHETIC Quick Study', 'Instant', 'Draw a card.', { manaCost: '{U}' });
const FILLER = Array.from({ length: 8 }, () => 'Plains');

const build = (activeSeat: 0 | 1 = 0) =>
  scenario({ seats: 3 })
    .define(CHEKOV)
    .define(STUDY)
    .seat(0)
    .hand(STUDY.name)
    .battlefield(CHEKOV.name)
    .battlefield('Island')
    .library('Swamp', 'Mountain', 'Serra Angel', 'Forest', ...FILLER)
    .seat(1)
    .library('Island', 'Serra Angel', ...FILLER)
    .seat(2)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: activeSeat, turn: 3 })
    .build();

describe('Pavel Chekov, First Posting', () => {
  test('the replacement is the engine’s random-order draw reveal', () => {
    expect(CHEKOV.faces[0]?.abilities[0]).toMatchObject({
      kind: 'replacement',
      replacement: { kind: 'drawRevealUntil', bottom: 'random' },
    });
  });

  test('a draw of mine: nonland chosen, the first nonland goes to my hand and the two lands go to the bottom, unasked', () => {
    const g = build();
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.handSize(0, 1);
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(FILLER.length + 3);
    expect([...library.slice(-2)].sort()).toEqual([g.id('Mountain'), g.id('Swamp')].sort());
    expect(g.events.filter((e) => e.kind === 'cardDrawn')).toHaveLength(0);
    g.expect.invariants();
  });

  test('declining the replacement draws the top card', () => {
    const g = build();
    g.act(0).cast(STUDY.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone('Swamp', 'hand', { seat: 0 });
  });

  test('an opponent’s draw is not replaced', () => {
    const g = scenario({ seats: 3 })
      .define(CHEKOV)
      .define(STUDY)
      .seat(0)
      .battlefield(CHEKOV.name)
      .library(...FILLER)
      .seat(1)
      .hand(STUDY.name)
      .battlefield('Island')
      .library('Island', 'Serra Angel', ...FILLER)
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(STUDY.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.handSize(1, 1);
  });
});
