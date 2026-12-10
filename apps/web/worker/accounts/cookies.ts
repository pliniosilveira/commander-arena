/**
 * The accounts' two cookies. Both are `HttpOnly` (no page script reads them), `Secure`, `SameSite=Lax` (sent on the provider's
 * redirect back, which is a top-level navigation, and not on another site's requests) and `Path=/`. The `__Host-` prefix makes the
 * browser refuse them unless they are exactly that, with no `Domain`: another host under the same domain cannot plant one.
 */

/** The session: a random token whose SHA-256 is the key of a `sessions` row. */
export const SESSION_COOKIE = '__Host-ca_session';

/** The sign-in in progress, for ten minutes: `<provider>.<state>.<PKCE verifier>`. */
export const LOGIN_COOKIE = '__Host-ca_login';

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (header === null) return null;
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

export function setCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Max-Age=${maxAgeSeconds}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(name: string): string {
  return setCookie(name, '', 0);
}
