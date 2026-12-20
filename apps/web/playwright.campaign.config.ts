import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

/**
 * The story campaign browser tests (issue 1175): the real Worker under `wrangler dev` with a local D1 database and four seeded
 * players (`e2e/campaign/serve.ts`), a scripted Claude, and the real Scryfall. One server, the tests in parallel, each as its own
 * player. Apart from `pnpm e2e` because it needs the Worker, not `vite preview`; the nightly `Full` workflow runs it with
 * `pnpm e2e:campaign`.
 */
const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium';
const executablePath =
  process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined);

const PORT = process.env.CAMPAIGN_PORT ?? '8790';

export default defineConfig({
  testDir: 'e2e/campaign',
  testMatch: '**/*.campaign.ts',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['list']],
  // Enemy decks are built from real Scryfall searches, and a battle runs a game with the built-in AI.
  timeout: 240_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1366, height: 768 },
    trace: 'retain-on-failure',
    ...(executablePath === undefined ? {} : { launchOptions: { executablePath } }),
  },
  webServer: {
    command: 'pnpm build && node e2e/campaign/serve.ts',
    url: `http://localhost:${PORT}`,
    env: { CAMPAIGN_PORT: PORT },
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
