// Plot from the top of the library and plot made by an effect from a look at the library (Fblthp, Lost on the Range and Make Your Own Luck, issue 1148): "The top card of your library has
// plot. The plot cost is equal to its mana cost.", "You may plot nonland cards from the top of your library." and "Look at the top three cards of your library. You may exile a nonland card
// from among them. If you do, it becomes plotted. Put the rest into your hand." (SYNTHETIC cards of src/cards/fixtures/synthetic-jump-start.ts.)
// Pins: CR 702.170a (plot), 702.170c-d (plotted by an effect, cast free in a later turn), 702.170f (plot from another zone than the hand), 107.3d (X in a special action's cost),
// 202.1b and 118.6 (no mana cost is unpayable), and the rulings of Fblthp (a card with plot of its own may use either cost; an instant plotted this way is still cast at sorcery timing).
import { describe, expect, test } from 'vitest';
import { getLegalActions, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const TOP = 'SYNTHETIC Plot Top'; // look at the top card, it has plot for its mana cost, plot nonland cards from the top
const GRANT = 'SYNTHETIC Plot Top Grant'; // the top card has plot for its mana cost (no permission to plot from the library)
const FROM_TOP = 'SYNTHETIC Plot From Top'; // plot nonland cards from the top (no plot given)
const DRAW = 'SYNTHETIC Plot Draw'; // {2}{U} sorcery, plot {1}{U}: draw a card
const GAIN = 'SYNTHETIC Plot Gain'; // {1}{U} instant, plot {U}: gain 2 life
const X_DRAIN = 'SYNTHETIC Jump X Drain'; // {X}{U} sorcery
const NO_COST = 'SYNTHETIC Plot No Cost'; // no mana cost
const LOOK = 'SYNTHETIC Look Plot'; // Make Your Own Luck's effect

function game(
  permanents: readonly string[],
  library: readonly string[],
  pool = 'UUUUUU',
  hand: readonly string[] = [],
): ScenarioGame {
  const b = scenario()
    .seat(0)
    .library(...library, 'Island', 'Island', 'Island')
    .pool(pool);
  for (const p of permanents) b.battlefield(p);
  for (const h of hand) b.hand(h);
  return b
    .seat(1)
    .library('Island', 'Island', 'Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const libraryPlots = (g: ScenarioGame, seat: 0 | 1 = 0) => {
  const top = g.state.seats[seat]?.library[0];
  return getLegalActions(g.state, seat).flatMap((a) =>
    a.kind === 'plot' && a.object === top ? [a] : [],
  );
};

const freeCasts = (g: ScenarioGame, name: string) => {
  const card = g.find({ name, zone: 'exile' })[0];
  return getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'free',
  );
};

describe('the cards are valid', () => {
  for (const name of [TOP, GRANT, FROM_TOP, NO_COST, LOOK]) {
    test(name, () => expect(validateCard(syntheticCard(name))).toEqual([]));
  }
});

describe('"The top card of your library has plot. ... You may plot nonland cards from the top of your library." (CR 702.170a, 702.170f)', () => {
  test('the top card is offered for its mana cost, and plotting it exiles it from the library and keeps priority', () => {
    const g = game([TOP], ['Grizzly Bears'], 'GG');
    expect(libraryPlots(g)).toEqual([expect.objectContaining({ byManaCost: true })]);
    g.act(0).plot({ name: 'Grizzly Bears', zone: 'library' }, { pay: true, byManaCost: true });
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.stack([]);
    g.expect.pending('priority', 0);
    expect(g.state.seats[0]?.library).toHaveLength(3);
    // The payment was the mana cost {1}{G}.
    expect(g.state.seats[0]?.manaPool).toHaveLength(0);
    g.expect.invariants();
  });

  test('the plotted card is cast for free in its owner’s next turn, not this one', () => {
    const g = game([TOP], ['Grizzly Bears'], 'GG');
    g.act(0).plot({ name: 'Grizzly Bears', zone: 'library' }, { pay: true, byManaCost: true });
    expect(freeCasts(g, 'Grizzly Bears')).toEqual([]);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(freeCasts(g, 'Grizzly Bears')).toHaveLength(1);
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile' }, { alternative: 'free' });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
  });

  test('without the mana for the mana cost it is not offered', () => {
    expect(libraryPlots(game([TOP], ['Grizzly Bears'], 'G'))).toEqual([]);
  });

  test('a land on top is not plotted', () => {
    expect(libraryPlots(game([TOP], ['Forest']))).toEqual([]);
  });

  test('only in its controller’s main phase with an empty stack', () => {
    const g = game([TOP], [DRAW], 'UUUUUU', [GAIN]);
    g.advanceTo('beginningOfCombat');
    expect(libraryPlots(g)).toEqual([]);
    const busy = game([TOP], [DRAW], 'UUUUUU', [GAIN]);
    busy.act(0).cast(GAIN, { pay: true });
    expect(libraryPlots(busy)).toEqual([]);
  });

  test('a card with plot of its own may be plotted with either cost', () => {
    const g = game([TOP], [DRAW], 'UUU');
    const plots = libraryPlots(g);
    expect(plots).toHaveLength(2);
    expect(plots.filter((a) => a.byManaCost === true)).toHaveLength(1);
    // With {U}{U} only the plot cost {1}{U} is payable, not the mana cost {2}{U}.
    const two = game([TOP], [DRAW], 'UU');
    expect(libraryPlots(two)).toEqual([{ kind: 'plot', object: two.state.seats[0]?.library[0] }]);
    two.act(0).plot({ name: DRAW, zone: 'library' }, { pay: true });
    two.expect.zone(DRAW, 'exile', { seat: 0 });
    // Its own plot cost is not reduced as "plotting from your hand" would be; the payment spent both {U}.
    expect(two.state.seats[0]?.manaPool).toHaveLength(0);
  });

  test('an {X} in the mana cost is 0 (CR 107.3d)', () => {
    const g = game([TOP], [X_DRAIN], 'U');
    expect(libraryPlots(g)).toHaveLength(1);
    g.act(0).plot({ name: X_DRAIN, zone: 'library' }, { pay: true, byManaCost: true });
    g.expect.zone(X_DRAIN, 'exile', { seat: 0 });
  });

  test('a card with no mana cost has an unpayable plot cost (CR 202.1b, 118.6)', () => {
    expect(libraryPlots(game([TOP], [NO_COST]))).toEqual([]);
  });

  test('a plotted instant is still cast only in its owner’s main phase with an empty stack', () => {
    const g = game([TOP], [GAIN], 'UUU');
    g.act(0).plot({ name: GAIN, zone: 'library' }, { pay: true, byManaCost: true });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(freeCasts(g, GAIN)).toEqual([]);
    g.advanceTo('precombatMain');
    expect(freeCasts(g, GAIN)).toHaveLength(1);
  });

  test('the opponent may not plot the top card of the controller’s library, nor its own', () => {
    const g = game([TOP], ['Grizzly Bears'], 'GG');
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(libraryPlots(g, 0)).toEqual([]);
    expect(libraryPlots(g, 1)).toEqual([]);
  });

  test('the plot it gives works only in the library: a card in the hand is not plotted for its mana cost', () => {
    const g = game([TOP], ['Island'], 'GG', ['Grizzly Bears']);
    const bears = g.find({ name: 'Grizzly Bears', zone: 'hand' })[0];
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'plot' && a.object === bears?.id),
    ).toEqual([]);
  });
});

describe('each ability alone', () => {
  test('"has plot" alone: the top card cannot be plotted from the library', () => {
    expect(libraryPlots(game([GRANT], ['Grizzly Bears'], 'GG'))).toEqual([]);
  });

  test('"plot from the top" alone: only a card with plot of its own, for its own plot cost', () => {
    expect(libraryPlots(game([FROM_TOP], ['Grizzly Bears'], 'GG'))).toEqual([]);
    const g = game([FROM_TOP], [DRAW], 'UU');
    expect(libraryPlots(g)).toEqual([{ kind: 'plot', object: g.state.seats[0]?.library[0] }]);
  });
});

describe('"Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand." (CR 702.170c-d)', () => {
  const look = () => {
    const g = game([], ['Grizzly Bears', 'Forest', DRAW], 'GGGUU', [LOOK]);
    g.act(0).cast(LOOK, { pay: true });
    g.passAll();
    return g;
  };

  test('the card exiled becomes plotted, the rest go into the hand', () => {
    const g = look();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone(DRAW, 'hand', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(3);
    expect(freeCasts(g, 'Grizzly Bears')).toEqual([]);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(freeCasts(g, 'Grizzly Bears')).toHaveLength(1);
    g.expect.invariants();
  });

  test('a land is not offered, and declining puts all three into the hand', () => {
    const g = look();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a chooseCards decision');
    const forest = g.find({ name: 'Forest', zone: 'library' })[0];
    if (forest === undefined) throw new Error('no Forest');
    expect(d.legal).toHaveLength(2);
    expect(d.legal).not.toContain(forest.id);
    g.act(0).chooseCards();
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    expect(g.state.exile).toHaveLength(0);
  });
});
