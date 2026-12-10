/**
 * The seats of a multiplayer table (SPEC 4.5): the rules live with the lobby's data (`net/lobby.ts`), which the host's page sends to
 * its guests; the screens read them from here.
 */
export { MAX_SEATS, type SeatCount, seatCount } from '../../net/lobby';
