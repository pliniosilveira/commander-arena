/**
 * The ICE servers of a table's connections (SPEC 4.5): Cloudflare's public STUN server always, plus the TURN relay when an attempt
 * needs it (a direct attempt failed, `guest-table.ts`) and the Worker gives this table credentials (`POST /api/tables/<id>/turn`,
 * `worker/tables/turn.ts`). Without them (no relay set up, the table's cap reached, the dev server) a page still connects whenever
 * a direct path exists.
 */

export const STUN_ONLY: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];

/** A credential lasts 6 hours (`TURN_TTL_SECONDS`); a page asks again after 5. */
const REUSE_MS = 5 * 60 * 60 * 1000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class IceServers {
  private cached: { readonly at: number; readonly servers: RTCIceServer[] } | null = null;
  private inFlight: Promise<RTCIceServer[]> | null = null;
  /** Whether the last answer had the relay. */
  relay = false;

  constructor(
    private readonly tableId: string,
    private readonly fetchFn: FetchLike,
    private readonly now: () => number,
  ) {}

  get(): Promise<RTCIceServer[]> {
    const cached = this.cached;
    if (cached !== null && this.now() - cached.at < REUSE_MS)
      return Promise.resolve(cached.servers);
    if (this.inFlight !== null) return this.inFlight;
    this.inFlight = this.load().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async load(): Promise<RTCIceServer[]> {
    try {
      const response = await this.fetchFn(`/api/tables/${encodeURIComponent(this.tableId)}/turn`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (response.ok) {
        const body = (await response.json()) as { iceServers?: RTCIceServer[] };
        if (Array.isArray(body.iceServers) && body.iceServers.length > 0) {
          this.relay = true;
          this.cached = { at: this.now(), servers: body.iceServers };
          return body.iceServers;
        }
      }
    } catch {
      // No relay this time.
    }
    this.relay = false;
    return STUN_ONLY;
  }
}
