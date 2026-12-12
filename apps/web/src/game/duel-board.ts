/**
 * Which board a two-seat game is drawn on (docs/MORE_OPPONENTS_INVESTIGATION.md, "Board plan").
 * A duel is on the table board, as every game of three or more seats is, unless the URL asks for
 * the 1v1 board (`Board.tsx`) with `?board=classic`, or the build was made with
 * `VITE_DUEL_BOARD=classic` (how the e2e suite runs the whole browser suite on it). The 1v1 board
 * stays for a release or two as a way back; then it goes.
 */
export function duelOnTableBoard(search: string, buildValue?: string): boolean {
  const asked = new URLSearchParams(search).get('board');
  if (asked !== null) return asked !== 'classic';
  return buildValue !== 'classic';
}

/** The screen a game with this many seats starts on. */
export function gameScreen(
  seats: number,
  search: string,
  buildValue?: string,
): 'playing' | 'table' {
  return seats > 2 || duelOnTableBoard(search, buildValue) ? 'table' : 'playing';
}
