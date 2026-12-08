import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**'],
    // One module graph per worker instead of one per test file. Tests must leave no shared state
    // behind: restore what they stub (`vi.unstubAllEnvs`) and reset modules they import afresh.
    isolate: false,
  },
});
