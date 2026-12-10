/**
 * A page's WebSocket to its table's Durable Object (SPEC 4.5; `worker/tables/relay.ts` is the other end and defines these
 * messages): it carries only the WebRTC connection setup, and reopens by itself after a drop, waiting longer each time, until the
 * page closes it or the table ends.
 */

/** What the table sends (`ServerMessage` of `worker/tables/relay.ts`). */
export type TableEvent =
  | {
      readonly type: 'welcome';
      readonly peer: string;
      readonly role: 'host' | 'guest';
      readonly hostOnline: boolean;
    }
  | { readonly type: 'peer-joined'; readonly peer: string }
  | { readonly type: 'peer-left'; readonly peer: string }
  | { readonly type: 'host-online' }
  | { readonly type: 'host-offline' }
  | { readonly type: 'signal'; readonly from: string; readonly data: unknown }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'closed'; readonly reason: string; readonly code?: ClosedCode };

/** Why a table ended (`closed`): the host closed it, its time ran out, or its host was gone too long. */
export type ClosedCode = 'host-closed' | 'expired' | 'host-gone';

/** What the server says about a table (`POST /api/tables/<id>/status`): open (with or without its host, room or not), gone, or no answer. */
export type TableCheck =
  | { readonly kind: 'open'; readonly hostOnline: boolean; readonly full: boolean }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unknown' };

/** Asks the server about a table: `peer` is this page's, whose own socket does not count against the room. */
export async function checkTable(
  fetchFn: (url: string, init: RequestInit) => Promise<Response>,
  tableId: string,
  peer: string,
): Promise<TableCheck> {
  try {
    const query = new URLSearchParams({ peer });
    const response = await fetchFn(`/api/tables/${encodeURIComponent(tableId)}/status?${query}`, {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (response.status === 404) return { kind: 'gone' };
    if (!response.ok) return { kind: 'unknown' };
    const body = (await response.json()) as { hostOnline?: unknown; full?: unknown };
    return { kind: 'open', hostOnline: body.hostOnline === true, full: body.full === true };
  } catch {
    return { kind: 'unknown' };
  }
}

/** The members of the browser's `WebSocket` used here, so a test can pass a fake. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface SignalingOptions {
  readonly url: string;
  readonly onEvent: (event: TableEvent) => void;
  /** The socket opened (true) or closed (false). */
  readonly onOpen?: (open: boolean) => void;
  readonly connect?: (url: string) => SocketLike;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
}

const OPEN = 1;
/** Waits before reopening: 1 s, then longer, at most 15 s. */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

export class SignalingSocket {
  private socket: SocketLike | null = null;
  private wanted = true;
  private failures = 0;

  constructor(private readonly options: SignalingOptions) {
    this.open();
  }

  get isOpen(): boolean {
    return this.socket?.readyState === OPEN;
  }

  send(message: unknown): boolean {
    if (this.socket?.readyState !== OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  close(): void {
    this.wanted = false;
    this.socket?.close(1000, 'bye');
    this.socket = null;
  }

  private open(): void {
    const connect = this.options.connect ?? ((url) => new WebSocket(url) as SocketLike);
    const socket = connect(this.options.url);
    this.socket = socket;
    socket.onopen = () => {
      this.failures = 0;
      this.options.onOpen?.(true);
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let message: TableEvent;
      try {
        message = JSON.parse(event.data) as TableEvent;
      } catch {
        return;
      }
      if (message.type === 'closed') this.wanted = false;
      this.options.onEvent(message);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.options.onOpen?.(false);
      if (!this.wanted) return;
      const wait = BACKOFF_MS[Math.min(this.failures, BACKOFF_MS.length - 1)] ?? 15000;
      this.failures += 1;
      const setTimer = this.options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
      setTimer(() => {
        if (this.wanted && this.socket === null) this.open();
      }, wait);
    };
    socket.onerror = () => undefined;
  }
}

/** The WebSocket address of a table's setup channel, on the page's own host. */
export function tableSocketUrl(
  location: { readonly protocol: string; readonly host: string },
  tableId: string,
  role: 'host' | 'guest',
  peer: string,
): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams({ role, peer });
  return `${scheme}//${location.host}/api/tables/${encodeURIComponent(tableId)}/ws?${query}`;
}

/** A random peer id: 16 bytes in base64url (`isPeerId` of the relay accepts 16 to 64 such characters). */
export function newPeerId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
