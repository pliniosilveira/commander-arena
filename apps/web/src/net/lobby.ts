/**
 * The lobby of a multiplayer table (SPEC 4.5, issue 753 step 3), as plain data: who sits where before the game starts. The host's
 * page builds it from its guests, its own deck, the AI players and the turn order the host chose, and sends it to every guest
 * (`LobbyInfo`, `wire.ts`), so all pages show the same table.
 *
 * Seats: a game has at most `MAX_SEATS` players, and the host, the friends whose pages are connected and the AI players share them.
 * An AI can be added only to an empty seat; friends are never turned away by the lobby, so a friend who joins after the AIs filled
 * the table makes the table too full until the host removes an AI.
 *
 * Turn order: the host is seat 0 and the others follow in the order the host set (or shuffled). Play goes around the table in seat
 * order; who takes the first turn is chosen at random when the game starts (CR 103.1), so the order around the table is the whole
 * choice.
 */
import type { GuestInfo } from './host-session';
import type { LobbyInfo, LobbySeat } from './wire';

/** The engine plays two to six seats; the web table offers four until its layout takes more (M11). */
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

/** An AI player of the lobby: its seat key (`a1`, `a2`, …) and its deck. */
export interface LobbyAi {
  readonly key: string;
  readonly id: string;
  readonly name: string;
}

/** The host's seat key. */
export const HOST_KEY = 'host';

/**
 * The seats after the host's, in turn order: those `order` names that are still `present`, in that order, then the present ones it
 * does not name yet (newcomers), in the order given.
 */
export function orderedKeys(order: readonly string[], present: readonly string[]): string[] {
  const here = new Set(present);
  const out = order.filter((key) => here.has(key));
  const named = new Set(out);
  for (const key of present) if (!named.has(key)) out.push(key);
  return out;
}

/** `keys` with `key` moved one place earlier (`-1`) or later (`1`); unchanged at either end or when it is not there. */
export function moveKey(keys: readonly string[], key: string, delta: -1 | 1): string[] {
  const out = [...keys];
  const from = out.indexOf(key);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= out.length) return out;
  out[from] = out[to] as string;
  out[to] = key;
  return out;
}

/** `keys` in a random order (Fisher–Yates), `random` giving numbers in [0, 1). */
export function shuffledKeys(keys: readonly string[], random: () => number): string[] {
  const out = [...keys];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = out[i] as string;
    out[i] = out[j] as string;
    out[j] = a;
  }
  return out;
}

export interface LobbyInput {
  readonly hostName: string;
  /** The host's deck name, or null before it is chosen. */
  readonly hostDeck: string | null;
  /** The guests in the order they came. */
  readonly guests: readonly GuestInfo[];
  readonly ais: readonly LobbyAi[];
  /** The turn order the host set: seat keys after the host's. */
  readonly order: readonly string[];
}

function guestSeat(g: GuestInfo): LobbySeat {
  return {
    key: g.key,
    kind: 'guest',
    name: g.name ?? 'Someone',
    deck: g.deck,
    state: g.state,
    path: g.path,
    ping: g.ping,
    ready: g.ready,
  };
}

/**
 * The lobby as the pages show it: the host's seat, then the connected friends and the AIs in turn order; the friends without a
 * seat (joining, dropped, gone) apart. `you`: the seat key of the guest the lobby is for, marked on that seat.
 */
export function lobbyOf(input: LobbyInput, you: string | null = null): LobbyInfo {
  const mark = (seat: LobbySeat): LobbySeat => (seat.key === you ? { ...seat, you: true } : seat);
  const host: LobbySeat = {
    key: HOST_KEY,
    kind: 'host',
    name: input.hostName,
    deck: input.hostDeck,
    state: 'connected',
    path: null,
    ping: null,
    ready: input.hostDeck !== null,
  };
  const byKey = new Map<string, LobbySeat>();
  for (const g of input.guests) if (g.state === 'connected') byKey.set(g.key, guestSeat(g));
  for (const ai of input.ais) {
    byKey.set(ai.key, {
      key: ai.key,
      kind: 'ai',
      name: 'AI',
      deck: ai.name,
      state: 'connected',
      path: null,
      ping: null,
      ready: true,
    });
  }
  const keys = orderedKeys(input.order, [...byKey.keys()]);
  const seats = [host, ...keys.map((key) => byKey.get(key) as LobbySeat)].map(mark);
  const others = input.guests
    .filter((g) => g.state !== 'connected')
    .map(guestSeat)
    .map(mark);
  return { seats, others };
}

/** The keys of the seats after the host's, in the order the lobby shows them. */
export function seatKeys(lobby: LobbyInfo): string[] {
  return lobby.seats.filter((s) => s.kind !== 'host').map((s) => s.key);
}
