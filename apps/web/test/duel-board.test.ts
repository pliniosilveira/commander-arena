import { describe, expect, it } from 'vitest';
import { duelOnTableBoard, gameScreen } from '../src/game/duel-board';

describe('which board a game is drawn on', () => {
  it('draws a duel on the 1v1 board by default', () => {
    expect(duelOnTableBoard('')).toBe(false);
    expect(gameScreen(2, '')).toBe('playing');
  });

  it('draws a duel on the table board when the URL asks for it', () => {
    expect(duelOnTableBoard('?board=table')).toBe(true);
    expect(gameScreen(2, '?autostart=x&board=table')).toBe('table');
  });

  it('lets the URL turn a table-board build back to the 1v1 board', () => {
    expect(duelOnTableBoard('', 'table')).toBe(true);
    expect(duelOnTableBoard('?board=classic', 'table')).toBe(false);
  });

  it('always draws three or more seats on the table board', () => {
    expect(gameScreen(3, '')).toBe('table');
    expect(gameScreen(4, '?board=classic')).toBe('table');
  });
});
