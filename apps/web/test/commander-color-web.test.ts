/**
 * "If ~ is your commander, choose a color before the game begins" (CR 903.4b) in the web app: the question before the opening hand through the game host, its dialog and words, the log line, the
 * color on the commander, the opponent's own answer, and a saved table that replays the choice. SYNTHETIC commander (commander-color-deck.ts).
 */
import {
  type ChooseOptionDecision,
  deckOf,
  type GameState,
  type GameView,
  stateHash,
} from '@commander-arena/engine';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { chosenLabel, optionText, purposeNoun } from '../src/game/chosen';
import { GameHost } from '../src/game/host';
import type { NewGameOptions } from '../src/game/protocol';
import { createMemoryTableSave, type TableMeta } from '../src/game/table-save';
import { OptionDialog } from '../src/ui/decisions/OptionDialog';
import { optionPrompt } from '../src/ui/decisions/option-picker';
import { PIPER, piperDeck } from './commander-color-deck';

const clock = () => 0;
const ISAMARU = {
  cards: deckOf([
    ['Isamaru, Hound of Konda', 1],
    ['Plains', 99],
  ]),
  commanders: [0],
};
const options = (over: Partial<NewGameOptions> = {}): NewGameOptions => ({
  seed: 3,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  ai: 'casual',
  humanCards: piperDeck('Sol Ring'),
  ...over,
});

function question(view: GameView): ChooseOptionDecision {
  const d = view.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'commanderColor') throw new Error('no question');
  return d;
}

describe('through the game host', () => {
  test('the question comes before the opening hand; the answer deals it, is logged and shows on the commander', async () => {
    const host = new GameHost({ clock });
    const { snapshot } = await host.newGame(options());
    expect(question(snapshot.view).options).toEqual(['W', 'U', 'B', 'R', 'G']);
    expect(snapshot.view.seats[0]?.hand).toHaveLength(0);
    const next = await host.act({ kind: 'chooseOption', option: 'U' });
    expect(next.error).toBeNull();
    expect(next.view.pending?.kind).toBe('mulligan');
    expect(next.view.seats[0]?.hand).toHaveLength(7);
    expect(next.log.map((l) => l.text)).toContain(`You choose Blue as the color of ${PIPER}.`);
    const commander = next.view.seats[0]?.command.find((o) => o.name === PIPER);
    expect(commander?.colors).toEqual(['U']);
    expect(commander && chosenLabel(commander)?.title).toBe('Color chosen before the game: Blue');
  });

  test('an AI opponent answers for itself, and its color is public', async () => {
    const host = new GameHost({ clock });
    const { snapshot } = await host.newGame(
      options({ humanCards: ISAMARU, aiCards: piperDeck('Forest') }),
    );
    expect(snapshot.view.pending?.kind).toBe('mulligan');
    expect(snapshot.aiFallbacks).toBe(0);
    expect(snapshot.view.seats[1]?.command[0]?.colors).toEqual(['G']);
    expect(snapshot.log.map((l) => l.text)).toContain(
      `Opponent chooses Green as the color of ${PIPER}.`,
    );
  });

  test('a saved table replays the choice into the same game', async () => {
    // SYNTHETIC: a made-up table id.
    const table: TableMeta = {
      tableId: 'TABLE0123456789b',
      hostName: 'Bea',
      versions: { build: 'test', engine: 1, parser: 1 },
      guests: [],
      seats: [
        { name: 'Bea', deck: 'white-knights', human: true },
        { name: 'AI', deck: 'swamp-forest', human: false },
      ],
      hostDeck: { id: 'white-knights', name: 'white-knights' },
      ais: [{ key: 'a1', id: 'swamp-forest', name: 'swamp-forest' }],
      order: ['a1'],
    };
    // A copy, as the page sends it: the game must not share a card object with the opponent's deck, which a save would part.
    const humanCards = structuredClone(piperDeck('Sol Ring'));
    const tableSave = createMemoryTableSave();
    const first = new GameHost({ clock, tableSave });
    await first.newGame(options({ hostName: 'Bea', table, humanCards }));
    const played = await first.act({ kind: 'chooseOption', option: 'R' });
    const second = new GameHost({ clock, tableSave });
    const resumed = await second.resumeGame();
    expect(resumed?.started.snapshot.view.pending).toEqual(played.view.pending);
    expect(resumed?.started.snapshot.view.seats[0]?.command[0]?.colors).toEqual(['R']);
    const hash = (h: GameHost) => stateHash((h as unknown as { state: GameState }).state);
    expect(hash(second)).toBe(hash(first));
  });
});

describe('the dialog and the words', () => {
  const ask = (offered: readonly string[]) =>
    ({
      id: 'd0',
      kind: 'chooseOption',
      seat: 0,
      purpose: 'commanderColor',
      options: offered,
      source: 'o0',
      sourceName: PIPER,
      sourceOracleText: '',
    }) as unknown as ChooseOptionDecision;

  test('says when and what, and that the deck limits the colors only when it does', () => {
    const all = optionPrompt(ask(['W', 'U', 'B', 'R', 'G']));
    expect(all).toContain(`Before the game begins, choose the color of your commander ${PIPER}.`);
    expect(all).not.toContain('Your deck allows only');
    expect(optionPrompt(ask(['G']))).toContain('Your deck allows only the colors shown.');
  });

  test('a button with the name of each color offered', () => {
    const html = renderToStaticMarkup(
      createElement(OptionDialog, {
        d: ask(['U', 'G']),
        view: null as unknown as GameView,
        act: () => {},
      }),
    );
    expect(html).toContain('Choose a color');
    expect(html).toContain('Blue');
    expect(html).toContain('Green');
    expect(html).not.toContain('White');
  });

  test('the words of the answer and its noun', () => {
    expect(optionText('commanderColor', 'G')).toBe('Green');
    expect(purposeNoun('commanderColor')).toBe('color');
  });
});
