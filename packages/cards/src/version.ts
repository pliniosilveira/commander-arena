/**
 * Raised by one after a merge to main that changed `packages/cards/src/` (what the parser reads, how a
 * card's support is decided, rule ids, which appear in reports): `.github/workflows/versions.yml`
 * (`tools/versions/bump.ts`) bumps it, never a pull request, because every two pull requests that
 * bumped it conflicted. Cached support reports (`SupportReport.parserVersion`, IndexedDB) are
 * recomputed when it changes.
 *
 * What each version added: the commits to `packages/cards/src/` between two bumps.
 * Keep this file to the one constant line that the bump rewrites.
 */
export const PARSER_VERSION = 293;
