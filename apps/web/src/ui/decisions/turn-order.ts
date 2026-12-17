/**
 * Where a seat sits in the turn order of a game that has not started playing yet: 1 for the starting player, then each next seat around the table
 * (CR 103.1: the order begins with the starting player and proceeds clockwise, the seat after `n` is `n + 1`). The order is never reversed before the first turn.
 */
export function turnPlace(seat: number, starter: number, seats: number): number {
  return ((((seat - starter) % seats) + seats) % seats) + 1;
}

/** "1st", "2nd", "3rd", "4th" for a place at the table. */
export function placeWord(place: number): string {
  const word = ['1st', '2nd', '3rd'][place - 1];
  return word ?? `${place}th`;
}
