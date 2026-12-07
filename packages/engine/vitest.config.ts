import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One module graph per worker instead of one per test file: about half of an isolated run was
    // the engine imported again for each file. Tests must leave no shared state behind.
    isolate: false,
  },
});
