// The engine every cards test file sees (vitest.config.ts): the real one, with `isFeatureSupported`
// answering false for the refs of `BLOCKED` while a "needs" test runs (blocked-features.ts). With
// `BLOCKED` empty, which is always the case outside `withoutFeature`, it answers as the engine does.
import { vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);
