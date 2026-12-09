/** Response helpers and the shared configuration of the accounts routes. */
import type { ClientCredentials, Fetch } from './providers';
import type { AccountDb, Provider } from './store';

export interface AccountsConfig {
  readonly db: AccountDb;
  readonly fetch: Fetch;
  /** Milliseconds since the epoch. */
  readonly now: () => number;
  /**
   * The one origin where sign-in works, such as `https://commander-arena.example.workers.dev`: the providers accept only the
   * redirect addresses registered with them, so a preview version, on a host of its own, has no sign-in.
   */
  readonly origin: string;
  /** The providers whose client id and secret are set; one without them is not offered. */
  readonly credentials: Partial<Record<Provider, ClientCredentials>>;
}

/** How long a session lasts: then the player signs in again. */
export const SESSION_DAYS = 30;
export const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

/** How long a sign-in may take at the provider. */
export const LOGIN_SECONDS = 600;

const NO_STORE = { 'cache-control': 'no-store' };

export function json(status: number, body: unknown, cookies: readonly string[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', ...NO_STORE });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

export function refuse(status: number, message: string, cookies: readonly string[] = []): Response {
  return json(status, { error: message }, cookies);
}

/** A redirect that is never cached and sends no address on: the sign-in callback's address carries the code. */
export function redirect(location: string, cookies: readonly string[] = []): Response {
  const headers = new Headers({ location, 'referrer-policy': 'no-referrer', ...NO_STORE });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 302, headers });
}
