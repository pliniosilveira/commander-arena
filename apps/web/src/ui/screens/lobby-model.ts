/**
 * The seats of a multiplayer table (SPEC 4.5): a game has at most `MAX_SEATS` players, and the host, the friends whose pages are
 * connected and the AI players share them. An AI can be added only to an empty seat; friends are never turned away by the lobby,
 * so a friend who joins after the AIs filled the table makes the table too full until the host removes an AI.
 */

/** The engine plays two to four seats. */
export const MAX_SEATS = 4;

export interface SeatCount {
  readonly used: number;
  /** Empty seats left: where an AI can still be added. */
  readonly empty: number;
  /** More players than seats: the game cannot start. */
  readonly over: boolean;
}

/** Seats taken by the host, the connected friends (even one still choosing a deck) and the AI players. */
export function seatCount(connectedFriends: number, ais: number): SeatCount {
  const used = 1 + connectedFriends + ais;
  return { used, empty: Math.max(0, MAX_SEATS - used), over: used > MAX_SEATS };
}
