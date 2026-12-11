/**
 * Which board a two-seat game is drawn on (docs/MORE_OPPONENTS_INVESTIGATION.md, "Board plan").
 * A duel is `Board.tsx` unless the URL asks for the table board with `?board=table`, or the build
 * was made with `VITE_DUEL_BOARD=table` (how the e2e comparison runs the whole browser suite on it).
 * Games of three or more seats always use the table board. A trial switch, not a setting.
 */
export function duelOnTableBoard(search: string, buildValue?: string): boolean {
  const asked = new URLSearchParams(search).get('board');
  if (asked !== null) return asked === 'table';
  return buildValue === 'table';
}

/** The screen a game with this many seats starts on. */
export function gameScreen(
  seats: number,
  search: string,
  buildValue?: string,
): 'playing' | 'table' {
  return seats > 2 || duelOnTableBoard(search, buildValue) ? 'table' : 'playing';
}
