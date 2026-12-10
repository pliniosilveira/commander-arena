/**
 * The messages of a multiplayer table on the WebRTC data channel between the host's page and a guest's (SPEC 4.5, issue 753):
 * plain structured data, written as JSON. A guest says `hello` with its versions (a mismatch is refused in plain words), sends its
 * deck as a `ReplayDeck` with the card data the host may not have, then plays with `act`; the host answers each `act` and sends
 * every snapshot of the guest's seat, and the whole game again (`started`) after a reconnect. `ping` measures and keeps the
 * channel alive; each ping carries the round trip the guest measured last, which the lobby shows. The host pings too, and each
 * side answers the other's ping at once: a side that hears nothing for a few seconds closes the channel (`heartbeat.ts`).
 *
 * The lobby (issue 753 step 3): the host sends each guest the table as it stands (`lobby`: every seat in turn order, with its
 * state, deck and readiness) whenever it changes. A guest may `leave`; the host may remove a guest (`refused` with code
 * `removed`). After a game the host goes `back-to-lobby` with the same guests connected, for a rematch.
 *
 * A data channel message has a size limit (`maxMessageSize`, 256 KiB in Chrome), and a snapshot with its log or a deck with its
 * card data may be larger, so every message travels in frames of `FRAME_BYTES` (`Framer`, `Deframer`).
 */
import { type ReplayDeck, replayDeckSchema } from '@commander-arena/cards';
import type { Action, SeatId } from '@commander-arena/engine';
import type { GameStarted, Snapshot } from '../game/protocol';

/** What both pages must share: the app build and the engine and parser versions (`version.ts`). */
export interface Versions {
  readonly build: string;
  readonly engine: number;
  readonly parser: number;
}

/** Who sits where, by seat: the name of each player (an AI is "AI") and the name of their deck. */
export interface TableSeat {
  readonly name: string;
  readonly deck: string;
  readonly human: boolean;
}

/** What a page calls a seat at a multiplayer table: a player by their name; an AI by its deck, marked "(AI)". */
export function seatLabelOf(seat: TableSeat): string {
  return seat.human ? seat.name : `${seat.deck} (AI)`;
}

/** How a seat's page is linked to the host's: joining, linked, dropped (it tries again by itself), or gone for good. */
export type SeatState = 'connecting' | 'connected' | 'away' | 'left';

/** The route a guest's connection took: straight between the two browsers, or through the TURN relay. */
export type LinkPath = 'direct' | 'relay';

/** One seat of the lobby as every page shows it. `key` is an opaque name of the seat, never a peer id. */
export interface LobbySeat {
  readonly key: string;
  readonly kind: 'host' | 'guest' | 'ai';
  readonly name: string;
  /** The deck's name, or null while none is chosen (or accepted). */
  readonly deck: string | null;
  readonly state: SeatState;
  /** A guest's connection, once known. */
  readonly path: LinkPath | null;
  /** A guest's last round trip to the host, in milliseconds. */
  readonly ping: number | null;
  /** The host and AIs are always ready; a guest once they pressed Ready with an accepted deck. */
  readonly ready: boolean;
  /** On a guest's page: this seat is theirs. */
  readonly you?: boolean;
}

/** The table before a game, as the host sends it to every guest. */
export interface LobbyInfo {
  /** The seats in turn order, the host first: who plays, and in which order, if the game starts now. */
  readonly seats: readonly LobbySeat[];
  /** Friends at the table without a seat right now: joining, dropped or gone. */
  readonly others: readonly LobbySeat[];
}

/** Why the host turned a page away for good: the guest's page explains each in its own words. */
export type RefusalCode = 'version' | 'full' | 'started' | 'removed' | 'replaced';

export type GuestMessage =
  | { readonly type: 'hello'; readonly versions: Versions; readonly name: string }
  | { readonly type: 'deck'; readonly deck: ReplayDeck }
  /** "I am ready to start" (or no longer). The host answers with its own `ready`, which is the truth. */
  | { readonly type: 'ready'; readonly ready: boolean }
  | { readonly type: 'act'; readonly seat: SeatId; readonly seq: number; readonly action: Action }
  /** `rtt`: the round trip of the guest's previous ping, in milliseconds, for the lobby. */
  | { readonly type: 'ping'; readonly at: number; readonly rtt?: number }
  /** The answer to the host's heartbeat `ping` (`heartbeat.ts`). */
  | { readonly type: 'pong'; readonly at: number }
  /** The guest leaves the table (before a game, or after conceding one). */
  | { readonly type: 'leave' };

export type HostMessage =
  /** `inGame`: a game is on. When it is not and the guest's page still holds one, that game is over: back to the lobby. */
  | { readonly type: 'welcome'; readonly hostName: string; readonly inGame?: boolean }
  | { readonly type: 'refused'; readonly reason: string; readonly code?: RefusalCode }
  | { readonly type: 'deck-ok' }
  | { readonly type: 'deck-refused'; readonly reason: string }
  /** Whether the host counts this guest as ready: the answer to the guest's `ready`; also sent when a changed deck clears it. */
  | { readonly type: 'ready'; readonly ready: boolean }
  | {
      readonly type: 'started';
      readonly seat: SeatId;
      readonly seats: readonly TableSeat[];
      readonly started: GameStarted;
    }
  | { readonly type: 'snapshot'; readonly snapshot: Snapshot }
  | { readonly type: 'answer'; readonly seq: number; readonly snapshot: Snapshot }
  | { readonly type: 'pong'; readonly at: number }
  /** The host's heartbeat (`heartbeat.ts`): the guest answers with a `pong` at once. */
  | { readonly type: 'ping'; readonly at: number }
  | { readonly type: 'lobby'; readonly lobby: LobbyInfo }
  /** The game is over (or the host ended it): the table is a lobby again, for the next game. */
  | { readonly type: 'back-to-lobby' };

/** The longest round trip a page reports, in milliseconds: anything longer is shown as this. */
export const MAX_RTT_MS = 60_000;

/** The longest player name, in characters. */
export const MAX_NAME = 24;

/** A player's name as the table shows it: one line, spaces collapsed, cut to `MAX_NAME`; "Guest" when empty. */
export function cleanName(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return line === '' ? 'Guest' : line;
}

/** Null when the two pages run the same versions, else the plain sentence the guest is shown. */
export function versionMismatch(host: Versions, guest: Versions): string | null {
  if (host.engine === guest.engine && host.parser === guest.parser && host.build === guest.build) {
    return null;
  }
  return 'Your friend is on a different version of Commander Arena. Both of you: reload the page, then try the link again.';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSeq = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function isVersions(value: unknown): value is Versions {
  return (
    isRecord(value) &&
    typeof value.build === 'string' &&
    typeof value.engine === 'number' &&
    typeof value.parser === 'number'
  );
}

/**
 * A guest's message as the host reads it, or null when it is not one. Only the shape is checked: an action is checked by the engine
 * (`applyAction` refuses anything illegal), its seat by the host's link (`SeatLink.act`), a deck by the import pipeline.
 */
export function parseGuestMessage(value: unknown): GuestMessage | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'hello':
      return isVersions(value.versions) && typeof value.name === 'string'
        ? { type: 'hello', versions: value.versions, name: cleanName(value.name) }
        : null;
    case 'deck': {
      const deck = replayDeckSchema.safeParse(value.deck);
      return deck.success && deck.data.hidden === undefined
        ? { type: 'deck', deck: deck.data as ReplayDeck }
        : null;
    }
    case 'ready':
      return typeof value.ready === 'boolean' ? { type: 'ready', ready: value.ready } : null;
    case 'act':
      return typeof value.seat === 'number' &&
        isSeq(value.seq) &&
        isRecord(value.action) &&
        typeof value.action.kind === 'string'
        ? {
            type: 'act',
            seat: value.seat,
            seq: value.seq,
            action: value.action as unknown as Action,
          }
        : null;
    case 'ping':
      if (typeof value.at !== 'number') return null;
      return typeof value.rtt === 'number' && Number.isFinite(value.rtt) && value.rtt >= 0
        ? { type: 'ping', at: value.at, rtt: Math.min(Math.round(value.rtt), MAX_RTT_MS) }
        : { type: 'ping', at: value.at };
    case 'pong':
      return typeof value.at === 'number' ? { type: 'pong', at: value.at } : null;
    case 'leave':
      return { type: 'leave' };
    default:
      return null;
  }
}

/** The host's message as the guest reads it. The host is trusted (SPEC 4.5): only the kind and its keys are checked. */
export function parseHostMessage(value: unknown): HostMessage | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'welcome':
      return typeof value.hostName === 'string' ? (value as unknown as HostMessage) : null;
    case 'refused':
    case 'deck-refused':
      return typeof value.reason === 'string' ? (value as unknown as HostMessage) : null;
    case 'deck-ok':
      return { type: 'deck-ok' };
    case 'ready':
      return typeof value.ready === 'boolean' ? { type: 'ready', ready: value.ready } : null;
    case 'started':
      return typeof value.seat === 'number' && Array.isArray(value.seats) && isRecord(value.started)
        ? (value as unknown as HostMessage)
        : null;
    case 'snapshot':
      return isRecord(value.snapshot) ? (value as unknown as HostMessage) : null;
    case 'answer':
      return isSeq(value.seq) && isRecord(value.snapshot)
        ? (value as unknown as HostMessage)
        : null;
    case 'pong':
      return typeof value.at === 'number' ? { type: 'pong', at: value.at } : null;
    case 'ping':
      return typeof value.at === 'number' ? { type: 'ping', at: value.at } : null;
    case 'lobby':
      return isRecord(value.lobby) &&
        Array.isArray(value.lobby.seats) &&
        Array.isArray(value.lobby.others)
        ? (value as unknown as HostMessage)
        : null;
    case 'back-to-lobby':
      return { type: 'back-to-lobby' };
    default:
      return null;
  }
}

/** The size of one frame on the data channel, in characters: well under every browser's message limit. */
export const FRAME_BYTES = 16 * 1024;

/**
 * Writes messages as frames: `<message id> <index> <count>\n<piece of the JSON text>`. The channel is ordered and reliable, so
 * the frames of a message arrive in order; the id only guards against a frame that does not belong.
 */
export class Framer {
  private next = 1;

  frames(message: unknown): string[] {
    const text = JSON.stringify(message);
    const id = this.next;
    this.next += 1;
    const count = Math.max(1, Math.ceil(text.length / FRAME_BYTES));
    const out: string[] = [];
    for (let index = 0; index < count; index += 1) {
      out.push(
        `${id} ${index} ${count}\n${text.slice(index * FRAME_BYTES, (index + 1) * FRAME_BYTES)}`,
      );
    }
    return out;
  }
}

/** Reads frames back into messages; `maxChars` bounds one message (a guest may not make the host hold a huge one). */
export class Deframer {
  private id = 0;
  private parts: string[] = [];
  private size = 0;

  constructor(private readonly maxChars: number) {}

  /**
   * The message a frame completes, `undefined` while one is still arriving. Throws on a frame that breaks the rules (out of
   * order, too big, not JSON): the caller closes the channel.
   */
  push(frame: string): unknown {
    const newline = frame.indexOf('\n');
    const header = newline < 0 ? null : /^(\d+) (\d+) (\d+)$/.exec(frame.slice(0, newline));
    if (header === null) throw new Error('unreadable frame');
    const id = Number(header[1]);
    const index = Number(header[2]);
    const count = Number(header[3]);
    const body = frame.slice(newline + 1);
    if (index === 0) {
      this.id = id;
      this.parts = [];
      this.size = 0;
    } else if (id !== this.id || index !== this.parts.length) {
      throw new Error('frame out of order');
    }
    if (count < 1 || index >= count) throw new Error('bad frame count');
    this.size += body.length;
    if (this.size > this.maxChars) throw new Error('message too big');
    this.parts.push(body);
    if (this.parts.length < count) return undefined;
    const text = this.parts.join('');
    this.parts = [];
    this.size = 0;
    return JSON.parse(text);
  }
}

/** The largest message the host reads from a guest: a deck with all its card data fits many times over. */
export const MAX_GUEST_MESSAGE_CHARS = 4 * 1024 * 1024;
/** The largest message a guest reads from the host: a whole snapshot with a long game's log. */
export const MAX_HOST_MESSAGE_CHARS = 64 * 1024 * 1024;
