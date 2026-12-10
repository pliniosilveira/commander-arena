/**
 * The Cloudflare Worker of the site (`wrangler.jsonc`). The static build is served by Cloudflare's assets before this code runs; a path
 * that is not a file comes here. It adds two things: the Archidekt route (`archidekt-proxy.ts`) and the optional accounts
 * (`accounts/routes.ts`, SPEC 4.4). Every other path is answered by the assets, exactly as before.
 */
import {
  type AccountsEnv,
  accountsConfig,
  handleAccounts,
  isAccountsPath,
} from './accounts/routes';
import { ARCHIDEKT_PREFIX, handleArchidekt } from './archidekt-proxy';

interface Env extends AccountsEnv {
  /** The static build (`assets.binding` in `wrangler.jsonc`). */
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(ARCHIDEKT_PREFIX)) {
      return handleArchidekt(request, (target, init) => fetch(target, init));
    }
    if (isAccountsPath(url.pathname)) {
      const config = accountsConfig(
        env,
        (target, init) => fetch(target, init),
        () => Date.now(),
      );
      return handleAccounts(request, config);
    }
    return env.ASSETS.fetch(request);
  },
};
