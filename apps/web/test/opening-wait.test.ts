import { deckOf, getView } from '@commander-arena/engine';
import { startGame } from '@commander-arena/engine/testing';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { OpeningWaitDialog } from '../src/ui/decisions/OpeningWaitDialog';
import { openingWait } from '../src/ui/decisions/opening-wait';
import { piperDeck } from './commander-color-deck';

const deck = (commander: string, land: string) => ({
  cards: deckOf([
    [commander, 1],
    [land, 99],
  ]),
  commanders: [0],
});

const table = () =>
  startGame({
    seed: 1,
    decks: [
      deck('Isamaru, Hound of Konda', 'Plains'),
      deck('Yargle, Glutton of Urborg', 'Swamp'),
      deck('Isamaru, Hound of Konda', 'Plains'),
    ],
  });

const players = [{ seat: 0, name: 'Ana' }, { seat: 1, name: 'Bo' }, { seat: 2 }];

describe('openingWait', () => {
  test('a player who is not asked sees who decides, in order from the starting player', () => {
    const g = table();
    const starter = g.state.turn.activeSeat;
    const other = (starter + 1) % 3;
    const view = getView(g.state, other);
    const wait = openingWait(view, players);
    expect(wait?.rows.map((r) => r.state)).toEqual(['deciding', 'waiting', 'waiting']);
    expect(wait?.rows[0]?.seat).toBe(starter);
    expect(wait?.mine).toBe('waiting');
    // The seat that is asked has a decision of its own: no waiting screen.
    expect(openingWait(getView(g.state, starter), players)).toBeNull();
  });

  test('after a keep the seat is marked kept, and the next one decides', () => {
    const g = table();
    const starter = g.state.turn.activeSeat;
    g.act(starter).keep();
    const wait = openingWait(getView(g.state, starter), players);
    expect(wait?.mine).toBe('kept');
    expect(wait?.rows.map((r) => r.state)).toEqual(['kept', 'deciding', 'waiting']);
  });

  test('a declared mulligan waits for the round (CR 103.5); in the next round a player who kept stays kept', () => {
    const g = table();
    const a = g.state.turn.activeSeat;
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    g.act(a).mulligan();
    const declared = openingWait(getView(g.state, a), players);
    expect(declared?.mine).toBe('mulligan');
    expect(declared?.rows.map((r) => r.state)).toEqual(['mulligan', 'deciding', 'waiting']);
    g.act(b).keep();
    g.act(c).keep();
    // The next round: A decides again, B and C have kept.
    const next = openingWait(getView(g.state, c), players);
    expect(next?.rows.map((r) => r.state)).toEqual(['deciding', 'kept', 'kept']);
    expect(next?.rows[0]?.mulligans).toBe(1);
  });

  test('a player who left the game is not listed', () => {
    const g = table();
    const a = g.state.turn.activeSeat;
    g.act(a).concede();
    const wait = openingWait(getView(g.state, (a + 2) % 3), players);
    expect(wait?.rows.map((r) => r.seat)).toEqual([(a + 1) % 3, (a + 2) % 3]);
  });

  test('nothing with one human, and nothing once the game has begun', () => {
    const g = table();
    expect(openingWait(getView(g.state, 1), undefined)).toBeNull();
    for (let i = 0; i < 3; i += 1) g.act(g.state.pending?.seat ?? 0).keep();
    expect(openingWait(getView(g.state, 1), players)).toBeNull();
  });
});

describe('before the hands are dealt (CR 903.4b)', () => {
  test('the others see who chooses a color, not an opening hand; afterwards the usual screen', () => {
    const own = piperDeck('Plains');
    const plain = deck('Yargle, Glutton of Urborg', 'Swamp');
    const g = startGame({ seed: 1, decks: [plain, own, plain] });
    const view = getView(g.state, 0);
    const wait = openingWait(view, players);
    if (wait === null) throw new Error('no waiting screen');
    expect(wait.dealt).toBe(false);
    expect(wait.deciding).toBe('Bo');
    const html = renderToStaticMarkup(createElement(OpeningWaitDialog, { view, wait }));
    expect(html).toContain('Bo chooses the color of their commander');
    expect(html).not.toContain('Your opening hand');
    g.act(1).chooseOption('W');
    const waiting = [0, 1, 2].find((s) => s !== g.state.pending?.seat) ?? 0;
    expect(openingWait(getView(g.state, waiting), players)?.dealt).toBe(true);
  });
});
