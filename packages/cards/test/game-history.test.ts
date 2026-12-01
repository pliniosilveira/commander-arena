/**
 * The game history file ("Submit my games"): the format the web app writes and `tools/ai/human-compare.ts` reads back. The games are
 * SYNTHETIC, not taken from a real game.
 */
import { describe, expect, test } from 'vitest';
import {
  HISTORY_FILE_KIND,
  HISTORY_GAME_FORMAT,
  type HistoryGame,
  historyFileText,
  historyGameText,
  parseHistoryFileText,
  parseHistoryGame,
} from '../src/index';

const game = (over: Partial<HistoryGame> = {}): HistoryGame => ({
  format: HISTORY_GAME_FORMAT,
  engine: 10,
  parser: 20,
  app: 'abc1234',
  seed: 5,
  seats: 2,
  freeMulligan: true,
  ai: 'normal',
  decks: [
    { name: 'Mine', precon: 'some-precon', decklist: 'Commander\n1 Synthetic Bear' },
    { name: 'test', hidden: 'swamp-forest' },
  ],
  emblems: [],
  actions: [
    { seat: 0, action: { kind: 'keepHand' } },
    { seat: 1, action: { kind: 'concede' } },
  ],
  result: { kind: 'win', winner: 0 },
  turns: 1,
  ...over,
});

describe('one game', () => {
  test('round-trips through its text', () => {
    expect(parseHistoryGame(JSON.parse(historyGameText(game())))).toEqual(game());
    const draw = game({ result: { kind: 'draw' } });
    expect(parseHistoryGame(JSON.parse(historyGameText(draw)))).toEqual(draw);
  });

  test('refuses another format, saying which', () => {
    expect(() => parseHistoryGame({ ...game(), format: 2 })).toThrow(
      /format 2; this tree reads format 1/,
    );
  });

  test('refuses a game that does not hang together', () => {
    expect(() => parseHistoryGame(game({ seats: 3 }))).toThrow(/3 seats but carries 2 decks/);
    expect(() => parseHistoryGame({ ...game(), extra: 1 })).toThrow(/not well formed/);
    expect(() => parseHistoryGame(game({ actions: [] }))).toThrow(/not well formed/);
    expect(() => parseHistoryGame(game({ result: { kind: 'win', winner: 7 } }))).toThrow(
      /not well formed at result/,
    );
  });
});

describe('the file', () => {
  test('carries every game, and a damaged game does not hide the others', () => {
    const text = historyFileText([game(), game({ seed: 6 })]);
    const parsed = parseHistoryFileText(text);
    expect(parsed).toEqual([
      { ok: true, game: game() },
      { ok: true, game: game({ seed: 6 }) },
    ]);
    const mixed = JSON.stringify({ kind: HISTORY_FILE_KIND, games: [game(), { format: 9 }] });
    const [first, second] = parseHistoryFileText(mixed);
    expect(first?.ok).toBe(true);
    expect(second).toEqual({ ok: false, index: 1, reason: expect.stringMatching(/format 9/) });
  });

  test('refuses what is not a history file', () => {
    expect(() => parseHistoryFileText('{nope')).toThrow(/not JSON/);
    expect(() => parseHistoryFileText('{"kind":"other","games":[]}')).toThrow(
      /not a "commander-arena-games" file/,
    );
  });
});
