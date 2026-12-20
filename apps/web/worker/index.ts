/**
 * The Cloudflare Worker of the site (`wrangler.jsonc`). The static build is served by Cloudflare's assets before this code runs; a path
 * that is not a file comes here, and so do the pages (`run_worker_first`), so that an old address can send them on (`moved.ts`).
 * It adds four things: the Archidekt route (`archidekt-proxy.ts`), the optional accounts (`accounts/routes.ts`, SPEC 4.4), the
 * campaigns saved on an account (`campaigns/routes.ts`, issue 1175) and the multiplayer tables (`tables/routes.ts`, SPEC 4.5), whose
 * Durable Object class is in the tables Worker (`tables/worker.ts`).
 * Every other path is answered by the assets, exactly as before.
 */
import {
  type AccountsEnv,
  accountsConfig,
  handleAccounts,
  isAccountsPath,
} from './accounts/routes';
import { ARCHIDEKT_PREFIX, handleArchidekt } from './archidekt-proxy';
import { handleCampaigns, isCampaignsPath } from './campaigns/routes';
import { D1CampaignDb } from './campaigns/store';
import { type MovedEnv, movedRedirect } from './moved';
import { handleTables, isTablesPath, type TableNamespace } from './tables/routes';
import { turnKeyOf } from './tables/turn';
import { D1UsageDb } from './tables/usage';

interface Env extends AccountsEnv, MovedEnv {
  /** The static build (`assets.binding` in `wrangler.jsonc`). */
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
  /** The tables' Durable Objects, in the tables Worker (`durable_objects` in `wrangler.jsonc`). */
  readonly TABLES?: TableNamespace;
  /** The TURN key of Cloudflare Realtime (`wrangler secret put`); without both there is no relay. */
  readonly TURN_KEY_ID?: string;
  readonly TURN_KEY_API_TOKEN?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const moved = movedRedirect(request, env);
    if (moved !== null) return moved;
    const url = new URL(request.url);
    if (url.pathname.startsWith(ARCHIDEKT_PREFIX)) {
      return handleArchidekt(request, (target, init) => fetch(target, init));
    }
    const accounts = () =>
      accountsConfig(
        env,
        (target, init) => fetch(target, init),
        () => Date.now(),
      );
    if (isAccountsPath(url.pathname)) return handleAccounts(request, accounts());
    if (isCampaignsPath(url.pathname)) {
      const config = accounts();
      return handleCampaigns(
        request,
        config === null || env.DB === undefined
          ? null
          : { accounts: config, campaigns: new D1CampaignDb(env.DB) },
      );
    }
    if (isTablesPath(url.pathname)) {
      const config = accounts();
      return handleTables(
        request,
        config === null || env.TABLES === undefined || env.DB === undefined
          ? null
          : {
              accounts: config,
              tables: env.TABLES,
              usage: new D1UsageDb(env.DB),
              turnKey: turnKeyOf(env),
            },
      );
    }
    return env.ASSETS.fetch(request);
  },
};
