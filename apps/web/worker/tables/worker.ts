/**
 * The tables Worker (`wrangler.tables.jsonc`): it only defines the Durable Object class of the multiplayer tables (SPEC 4.5).
 * The site's Worker (`../index.ts`) reaches the objects through its `TABLES` binding, named by `script_name`. The class lives
 * here, not in the site's Worker, because Cloudflare makes no version (preview) URL for a Worker that implements a Durable
 * Object: with the class in the site's Worker, pull requests had no preview link. Nothing calls this Worker directly.
 */
export { TableObject } from './table-object';

export default {
  fetch(): Response {
    return new Response('Not found', { status: 404 });
  },
};
