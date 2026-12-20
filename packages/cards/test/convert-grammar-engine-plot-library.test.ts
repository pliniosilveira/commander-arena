// The grammar and the engine together for plot from the top of the library and plot by an effect (issue 1148): Fblthp, Lost on the Range ("You may look at the top card of your library
// any time.", "The top card of your library has plot. The plot cost is equal to its mana cost.", "You may plot nonland cards from the top of your library.") and Make Your Own Luck ("Look
// at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand."). The card names are SYNTHETIC;
// the text is the real Oracle text. Pins: CR 702.170a, 702.170c-d, 702.170f, and "Plotting cards from your hand costs {2} less" not applying to a card plotted from the library.
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const fblthp = parsed(
  'SYNTHETIC Fblthp',
  'Legendary Creature — Homunculus',
  'Ward {2}\nYou may look at the top card of your library any time.\nThe top card of your library has plot. The plot cost is equal to its mana cost.\nYou may plot nonland cards from the top of your library.',
  { manaCost: '{1}{U}{U}', power: '1', toughness: '1', colors: ['U'] },
);
const luck = parsed(
  'SYNTHETIC Make Your Own Luck',
  'Sorcery',
  'Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand. (You may cast it as a sorcery on a later turn without paying its mana cost.)',
  { manaCost: '{3}{G}{U}', colors: ['G', 'U'] },
);
const doc = parsed(
  'SYNTHETIC Doc Aurlock',
  'Legendary Creature — Bear Druid',
  'Plotting cards from your hand costs {2} less.',
  { manaCost: '{2}{G}{U}', power: '3', toughness: '3', colors: ['G', 'U'] },
);

test.each([fblthp, luck, doc])('$name is a valid card', (card) => {
  expect(validateCard(card)).toEqual([]);
});

const BEARS = 'Grizzly Bears'; // {1}{G}
const PLOT = 'SYNTHETIC Plot Draw'; // {2}{U} sorcery, plot {1}{U}
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

describe('Fblthp: the top card of the library may be plotted for its mana cost', () => {
  const board = (top: string, pool: string, more: readonly string[] = []) =>
    scenario()
      .define(fblthp)
      .define(doc)
      .seat(0)
      .library(top, ...FILLER)
      .battlefield(fblthp.name, ...more)
      .pool(pool)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Grizzly Bears on top is plotted for {1}{G}, then cast free in a later turn', () => {
    const g = board(BEARS, 'GG');
    g.act(0).plot({ name: BEARS, zone: 'library' }, { pay: true, byManaCost: true });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).cast({ name: BEARS, zone: 'exile' }, { alternative: 'free' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield');
    g.expect.invariants();
  });

  test('a land on top is not plotted', () => {
    const g = board('Forest', 'GGGG');
    const top = g.state.seats[0]?.library[0];
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'plot' && a.object === top),
    ).toEqual([]);
  });

  test('"Plotting cards from your hand costs {2} less" does not reduce a plot from the library', () => {
    // The card's own plot {1}{U} with one {U}: payable only if the reduction applied.
    const g = board(PLOT, 'U', [doc.name]);
    const top = g.state.seats[0]?.library[0];
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'plot' && a.object === top),
    ).toEqual([]);
  });
});

describe('Make Your Own Luck: the card exiled becomes plotted, the rest go into the hand', () => {
  test('look, exile Grizzly Bears, it is cast free in a later turn', () => {
    const g = scenario()
      .define(luck)
      .seat(0)
      .library(BEARS, 'Forest', 'Island', ...FILLER)
      .hand(luck.name)
      .pool('GGGUU')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(luck.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).cast({ name: BEARS, zone: 'exile' }, { alternative: 'free' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield');
    g.expect.invariants();
  });
});
