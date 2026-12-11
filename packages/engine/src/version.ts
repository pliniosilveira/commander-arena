/**
 * Raised by one after a merge to main that changed `packages/engine/src/`: `.github/workflows/versions.yml`
 * (`tools/versions/bump.ts`) bumps it, never a pull request, because every two pull requests that bumped
 * it conflicted. Every game state records it (`GameState.engineVersion`). What each version changed:
 * the commits to `packages/engine/src/` between two bumps (`git log -p -- packages/engine/src/version.ts`
 * finds the bumps). Keep this file to the one constant line that the bump rewrites.
 */
export const ENGINE_VERSION = 292;
