import { describe, expect, it } from 'vitest';
import { duelOnTableBoard, gameScreen } from '../src/game/duel-board';

describe('which board a game is drawn on', () => {
  it('draws a duel on the table board by default', () => {
    expect(duelOnTableBoard('')).toBe(true);
    expect(gameScreen(2, '')).toBe('table');
    expect(gameScreen(2, '?autostart=x&board=table')).toBe('table');
  });

  it('draws a duel on the 1v1 board when the URL asks for it', () => {
    expect(duelOnTableBoard('?board=classic')).toBe(false);
    expect(gameScreen(2, '?autostart=x&board=classic')).toBe('playing');
  });

  it('lets a build pin the 1v1 board, and the URL still wins', () => {
    expect(duelOnTableBoard('', 'classic')).toBe(false);
    expect(duelOnTableBoard('?board=table', 'classic')).toBe(true);
  });

  it('always draws three or more seats on the table board', () => {
    expect(gameScreen(3, '')).toBe('table');
    expect(gameScreen(4, '?board=classic')).toBe('table');
  });
});
