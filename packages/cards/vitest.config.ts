import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One module graph per worker instead of one per test file: most of an isolated run was the
    // parser and the engine imported again for each file. Tests must leave no shared state behind.
    isolate: false,
    // The engine, with the feature check the "needs" tests switch off (blocked-features.ts), for
    // every file: without isolation the parser keeps the engine it imported first, so the mock must
    // be the same for all files or a test's blocked feature would reach a parser bound to the real one.
    setupFiles: ['./test/setup-engine-mock.ts'],
  },
});
