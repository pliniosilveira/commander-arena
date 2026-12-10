/**
 * One open connection between the host's page and a guest's, as the table code sees it: messages in and out, and its end. The real
 * one is a WebRTC data channel in frames (`framedLink`); the tests use an in-memory pair.
 */
import { Deframer, Framer } from './wire';

export interface Link {
  send(message: unknown): void;
  close(): void;
  /** Set by the owner: each message received, already parsed from JSON. */
  onmessage: ((message: unknown) => void) | null;
  /** Set by the owner: the connection is gone (closed by either side, or broken). Called once. */
  onclose: (() => void) | null;
}

/** The members of `RTCDataChannel` a link uses. */
export interface DataChannelLike {
  readonly readyState: string;
  send(data: string): void;
  close(): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

/** A link over an open data channel, every message in frames; a frame that breaks the rules closes it. */
export function framedLink(channel: DataChannelLike, maxChars: number): Link {
  const framer = new Framer();
  const deframer = new Deframer(maxChars);
  let closed = false;
  const link: Link = {
    onmessage: null,
    onclose: null,
    send(message) {
      if (closed || channel.readyState !== 'open') return;
      try {
        for (const frame of framer.frames(message)) channel.send(frame);
      } catch {
        // The channel broke while sending: its close event follows.
      }
    },
    close() {
      end();
      try {
        channel.close();
      } catch {
        // Already closed.
      }
    },
  };
  function end(): void {
    if (closed) return;
    closed = true;
    link.onclose?.();
  }
  channel.onmessage = (event) => {
    if (closed || typeof event.data !== 'string') return;
    let message: unknown;
    try {
      message = deframer.push(event.data);
    } catch {
      link.close();
      return;
    }
    if (message !== undefined) link.onmessage?.(message);
  };
  channel.onclose = end;
  channel.onerror = end;
  return link;
}

/** A browser data channel as a `DataChannelLike`. */
export function rtcChannel(channel: RTCDataChannel): DataChannelLike {
  let onmessage: DataChannelLike['onmessage'] = null;
  let onclose: DataChannelLike['onclose'] = null;
  let onerror: DataChannelLike['onerror'] = null;
  return {
    get readyState() {
      return channel.readyState;
    },
    send: (data) => channel.send(data),
    close: () => channel.close(),
    get onmessage() {
      return onmessage;
    },
    set onmessage(fn) {
      onmessage = fn;
      channel.onmessage = fn === null ? null : (event) => fn({ data: event.data });
    },
    get onclose() {
      return onclose;
    },
    set onclose(fn) {
      onclose = fn;
      channel.onclose = fn;
    },
    get onerror() {
      return onerror;
    },
    set onerror(fn) {
      onerror = fn;
      channel.onerror = fn;
    },
  };
}
