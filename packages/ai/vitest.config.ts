import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One module graph per worker instead of one per test file: an isolated run spent much of its
    // time importing the engine again for each file. Tests must leave no shared state behind.
    isolate: false,
  },
});
