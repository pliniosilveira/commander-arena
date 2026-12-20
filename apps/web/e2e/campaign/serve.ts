/**
 * The server of the campaign browser tests (`*.campaign.ts`, `playwright.campaign.config.ts`, issue 1175): the real Worker under
 * `wrangler dev`, with the D1 database in a fresh local folder and four signed-in players, one per test, so the tests run in
 * parallel without sharing campaigns, the 3-campaign limit or save versions.
 *
 * It applies the D1 migrations, adds the SYNTHETIC players and their sessions (cookie values in `PLAYER_TOKENS`), then serves on
 * `CAMPAIGN_PORT` (default 8790) with `AUTH_ORIGIN` set to that origin, so accounts work there. Run from `apps/web` after
 * `pnpm build`: `node e2e/campaign/serve.ts`.
 *
 * It is also the way to play a campaign locally by hand, real Claude included, without touching the production database: start it,
 * open the address it prints, run the line it prints in the page's console to sign in as a test player, then add your API key on
 * the Claude opponent page. The database is thrown away when the server stops.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** SYNTHETIC: the session tokens of the test players, only ever stored in a throwaway local database. */
export const PLAYER_TOKENS = [1, 2, 3, 4].map(
  (n) => `synthetic-campaign-e2e-session-token-000${n}`,
);
export const CAMPAIGN_PORT = process.env.CAMPAIGN_PORT ?? '8790';
export const SESSION_COOKIE = '__Host-ca_session';

const CONFIG = path.resolve(import.meta.dirname, '../../../../wrangler.jsonc');
/** The tables Worker, which holds the Durable Object class the site's Worker binds to; `wrangler dev` runs it beside. */
const TABLES_CONFIG = path.resolve(import.meta.dirname, '../../../../wrangler.tables.jsonc');

function wrangler(args: readonly string[]): void {
  const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    stdio: 'inherit',
    env: { ...process.env, CI: '1' },
  });
  if (result.status !== 0) throw new Error(`wrangler ${args.join(' ')} failed`);
}

function seedSql(): string {
  return PLAYER_TOKENS.flatMap((token, index) => {
    const id = `e2e-player-${index + 1}`;
    const hash = createHash('sha256').update(token).digest('hex');
    return [
      `INSERT INTO users (id, display_name, created_at) VALUES ('${id}', 'Player ${index + 1}', 0);`,
      `INSERT INTO identities (provider, provider_user_id, user_id, created_at) VALUES ('github', 'campaign-e2e-${index + 1}', '${id}', 0);`,
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('${hash}', '${id}', 0, 4102444800000);`,
    ];
  }).join('\n');
}

function main(): void {
  const state = mkdtempSync(path.join(tmpdir(), 'commander-arena-campaign-'));
  const common = ['--config', CONFIG, '--local', '--persist-to', state];
  wrangler(['d1', 'migrations', 'apply', 'commander-arena', ...common]);
  const seed = path.join(state, 'seed.sql');
  writeFileSync(seed, seedSql());
  wrangler(['d1', 'execute', 'commander-arena', ...common, '--file', seed]);
  const origin = `http://localhost:${CAMPAIGN_PORT}`;
  console.log(
    `\nCampaign test server: open ${origin} (localhost, not the 127.0.0.1 address wrangler shows below: accounts work only on ${origin}).\nTo sign in as test player 1, run this in the page's console, then reload:\n  document.cookie = '${SESSION_COOKIE}=${PLAYER_TOKENS[0]}; Path=/; Secure'\n`,
  );
  const server = spawn(
    'pnpm',
    [
      'exec',
      'wrangler',
      'dev',
      '--config',
      CONFIG,
      '--config',
      TABLES_CONFIG,
      '--persist-to',
      state,
      '--port',
      CAMPAIGN_PORT,
      '--ip',
      '127.0.0.1',
      '--var',
      `AUTH_ORIGIN:${origin}`,
    ],
    { stdio: 'inherit', env: { ...process.env, CI: '1' } },
  );
  const stop = () => server.kill('SIGTERM');
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  server.on('exit', (code) => process.exit(code ?? 0));
}

if (process.argv[1] === import.meta.filename) main();
