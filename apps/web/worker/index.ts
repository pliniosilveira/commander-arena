/**
 * The Cloudflare Worker of the site (`wrangler.jsonc`). The static build is served by Cloudflare's assets before this code runs; a path
 * that is not a file comes here. The Archidekt route (`archidekt-proxy.ts`) is the only thing it adds: every other path is answered by
 * the assets, exactly as before.
 */
import { ARCHIDEKT_PREFIX, handleArchidekt } from './archidekt-proxy';

interface Env {
  /** The static build (`assets.binding` in `wrangler.jsonc`). */
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(ARCHIDEKT_PREFIX)) {
      return handleArchidekt(request, (target, init) => fetch(target, init));
    }
    return env.ASSETS.fetch(request);
  },
};
