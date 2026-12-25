/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { readBuildInfo } from './build-info.ts';
import { ARCHIDEKT_PREFIX, handleArchidekt } from './worker/archidekt-proxy.ts';

const build = readBuildInfo(process.env);

/** Cloudflare refuses a static asset above this size, and the deploy fails with it. */
const MAX_ASSET_BYTES = 25 * 1024 * 1024;

/** Fails the build for a file the deploy would refuse, so CI says it and not only the deploy. */
function assetSizeLimit(): Plugin {
  return {
    name: 'asset-size-limit',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const [name, output] of Object.entries(bundle)) {
        const source = output.type === 'chunk' ? output.code : output.source;
        const bytes = Buffer.byteLength(source);
        if (bytes > MAX_ASSET_BYTES)
          this.error(`${name} is ${bytes} bytes, over ${MAX_ASSET_BYTES}`);
      }
    },
  };
}

/** The deployed Worker's Archidekt route (`worker/archidekt-proxy.ts`) on the dev server, so a link import works under `pnpm dev`. */
function archidektRoute(): Plugin {
  return {
    name: 'archidekt-route',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === undefined || !req.url.startsWith(ARCHIDEKT_PREFIX)) return next();
        const request = new Request(new URL(req.url, 'http://localhost'), {
          method: req.method ?? 'GET',
        });
        void handleArchidekt(request, (url, init) => fetch(url, init)).then(async (answer) => {
          res.statusCode = answer.status;
          for (const [key, value] of answer.headers) res.setHeader(key, value);
          res.end(Buffer.from(await answer.arrayBuffer()));
        }, next);
      });
    },
  };
}

export default defineConfig({
  // Relative base so the static build works from any path (GitHub Pages project sites).
  base: './',
  plugins: [react(), archidektRoute(), assetSizeLimit()],
  // The ready-made decks' snapshots grow with every deck: they are split over several chunks,
  // each well under the asset limit.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'precon-snapshots',
              test: /src[\\/]precons[\\/](snapshots|challenges)[\\/]/,
              maxSize: 6 * 1024 * 1024,
            },
          ],
        },
      },
    },
  },
  // The game Worker loads the hidden test decks as a chunk of their own (`game/precons.ts`), which
  // needs the code-splitting `es` format; it is already a module Worker (`game/client.ts`).
  worker: { format: 'es' },
  // The build identifier of the start screen's footer (`src/version.ts`, D-215).
  define: {
    __APP_COMMIT__: JSON.stringify(build.commit),
    __APP_COMMIT_DATE__: JSON.stringify(build.date),
  },
  // One module graph per test worker instead of one per test file: an isolated run spent most of
  // its time importing the engine, the parser and React again for each file. Tests must leave no
  // shared state behind.
  test: { isolate: false },
});
