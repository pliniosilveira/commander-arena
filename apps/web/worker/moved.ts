/**
 * The site's old addresses send visitors on to the one it lives at now. `REDIRECT_HOSTS` (`wrangler.jsonc`) lists the old host
 * names, comma-separated; a request to one of them is answered with a permanent redirect to the same path and query on
 * `AUTH_ORIGIN`. Any other host, a preview version's included, is served as before.
 */
export interface MovedEnv {
  readonly AUTH_ORIGIN?: string;
  readonly REDIRECT_HOSTS?: string;
}

/** The redirect for a request to an old host, or null to serve the request here. */
export function movedRedirect(request: Request, env: MovedEnv): Response | null {
  const origin = env.AUTH_ORIGIN?.replace(/\/+$/, '');
  if (origin === undefined || origin === '' || env.REDIRECT_HOSTS === undefined) return null;
  const url = new URL(request.url);
  const host = url.host.toLowerCase();
  const target = new URL(origin);
  if (host === target.host) return null;
  const hosts = env.REDIRECT_HOSTS.split(',').map((h) => h.trim().toLowerCase());
  if (!hosts.includes(host)) return null;
  // 301 for a page load; 308 keeps the method and body of anything else (an API call).
  const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308;
  return new Response(null, {
    status,
    headers: { Location: `${origin}${url.pathname}${url.search}` },
  });
}
