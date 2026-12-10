import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

/**
 * The multiplayer browser test (issue 753): two browser contexts, a host and a guest, at one table of the real Worker under
 * `wrangler dev` (`e2e/multiplayer/serve.ts`), connected by a WebRTC data channel. Apart from `pnpm e2e` because it needs
 * the Worker, not `vite preview`; the nightly `Full` workflow runs it with `pnpm e2e:multiplayer`.
 */
const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium';
const executablePath =
  process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined);

const PORT = process.env.MP_PORT ?? '8789';

export default defineConfig({
  testDir: 'e2e/multiplayer',
  testMatch: '**/*.mp.ts',
  workers: 1,
  retries: 0,
  reporter: [['list']],
  // Two pages each run a game client and the host's page runs the AI: CI is several times slower than a laptop.
  timeout: 300_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1366, height: 768 },
    trace: 'off',
    launchOptions: {
      ...(executablePath === undefined ? {} : { executablePath }),
      // Plain host candidates: a CI machine resolves no `.local` (mDNS) names, which Chromium uses to hide local addresses.
      args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
    },
  },
  webServer: {
    command: 'pnpm build && node e2e/multiplayer/serve.ts',
    url: `http://localhost:${PORT}`,
    env: { MP_PORT: PORT },
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
