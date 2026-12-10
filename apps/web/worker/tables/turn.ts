/**
 * Short-lived TURN relay credentials from Cloudflare Realtime TURN (SPEC 4.5). The Worker holds the TURN key (its id and its secret,
 * set with `wrangler secret put TURN_KEY_ID` and `TURN_KEY_API_TOKEN`) and asks Cloudflare for credentials that expire after
 * `TURN_TTL_SECONDS`; the browsers never see the key. Without the two secrets there is no relay, and the browsers connect
 * directly or not at all.
 *
 * The relay is a backup: a page puts these servers next to the STUN servers, and WebRTC prefers a direct path (a host or a
 * server-reflexive candidate) whenever one works, so the relay carries traffic only when the networks block the direct one.
 */
import type { Fetch } from '../accounts/providers';

/** Long enough for a long game, short enough that a leaked credential soon stops working (Cloudflare allows up to 48 hours). */
export const TURN_TTL_SECONDS = 6 * 60 * 60;

export interface TurnKey {
  readonly id: string;
  readonly token: string;
}

/** One entry of `RTCConfiguration.iceServers`, as plain data. */
export interface IceServer {
  readonly urls: string | readonly string[];
  readonly username?: string;
  readonly credential?: string;
}

export function turnKeyOf(env: {
  readonly TURN_KEY_ID?: string;
  readonly TURN_KEY_API_TOKEN?: string;
}): TurnKey | null {
  const id = env.TURN_KEY_ID?.trim();
  const token = env.TURN_KEY_API_TOKEN?.trim();
  return id && token ? { id, token } : null;
}

function isIceServer(value: unknown): value is IceServer {
  if (typeof value !== 'object' || value === null) return false;
  const server = value as Record<string, unknown>;
  const urls = server.urls;
  const urlsOk =
    typeof urls === 'string' || (Array.isArray(urls) && urls.every((u) => typeof u === 'string'));
  return (
    urlsOk &&
    (server.username === undefined || typeof server.username === 'string') &&
    (server.credential === undefined || typeof server.credential === 'string')
  );
}

/** Asks Cloudflare for one set of ICE servers with fresh TURN credentials; null when it fails (the page then goes without). */
export async function mintIceServers(key: TurnKey, fetchFn: Fetch): Promise<IceServer[] | null> {
  const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(key.id)}/credentials/generate-ice-servers`;
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${key.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { iceServers?: unknown };
    const servers = body.iceServers;
    if (!Array.isArray(servers) || !servers.every(isIceServer)) return null;
    return servers;
  } catch {
    return null;
  }
}
