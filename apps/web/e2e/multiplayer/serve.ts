/**
 * The server of the multiplayer browser test (`table.mp.ts`, `playwright.multiplayer.config.ts`): the real Worker under
 * `wrangler dev`, beside the tables Worker that holds its Durable Objects, with the D1 database in a fresh local folder, and one
 * signed-in host.
 *
 * It applies the D1 migrations, then adds a SYNTHETIC user ("Bea") and a session whose cookie value is `HOST_SESSION_TOKEN`
 * (the test sets that cookie on the host's page), then serves on `MP_PORT` (default 8789) with `AUTH_ORIGIN` set to that origin,
 * so tables can be made there. Run from `apps/web`: `node e2e/multiplayer/serve.ts` (after `pnpm build`).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** SYNTHETIC: the session token of the test's host, only ever stored in a throwaway local database. */
export const HOST_SESSION_TOKEN = 'synthetic-multiplayer-e2e-session-token-0001';
export const MP_PORT = process.env.MP_PORT ?? '8789';

const CONFIG = path.resolve(import.meta.dirname, '../../../../wrangler.jsonc');
/** The tables Worker, which holds the Durable Object class; `wrangler dev` runs it beside the site's Worker. */
const TABLES_CONFIG = path.resolve(import.meta.dirname, '../../../../wrangler.tables.jsonc');

function wrangler(args: readonly string[]): void {
  const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    stdio: 'inherit',
    env: { ...process.env, CI: '1' },
  });
  if (result.status !== 0) throw new Error(`wrangler ${args.join(' ')} failed`);
}

function main(): void {
  const state = mkdtempSync(path.join(tmpdir(), 'commander-arena-mp-'));
  const common = ['--config', CONFIG, '--local', '--persist-to', state];
  wrangler(['d1', 'migrations', 'apply', 'commander-arena', ...common]);
  const hash = createHash('sha256').update(HOST_SESSION_TOKEN).digest('hex');
  const seed = path.join(state, 'seed.sql');
  writeFileSync(
    seed,
    [
      "INSERT INTO users (id, display_name, created_at) VALUES ('e2e-host', 'Bea', 0);",
      "INSERT INTO identities (provider, provider_user_id, user_id, created_at) VALUES ('github', 'e2e-1', 'e2e-host', 0);",
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ('${hash}', 'e2e-host', 0, 4102444800000);`,
    ].join('\n'),
  );
  wrangler(['d1', 'execute', 'commander-arena', ...common, '--file', seed]);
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
      MP_PORT,
      '--ip',
      '127.0.0.1',
      '--var',
      `AUTH_ORIGIN:http://localhost:${MP_PORT}`,
    ],
    { stdio: 'inherit', env: { ...process.env, CI: '1' } },
  );
  const stop = () => server.kill('SIGTERM');
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  server.on('exit', (code) => process.exit(code ?? 0));
}

if (process.argv[1] === import.meta.filename) main();
