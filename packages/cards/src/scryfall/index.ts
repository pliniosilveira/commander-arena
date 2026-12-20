/** The Scryfall client: schema, request queue, cache and name resolution (SPEC 6.2). */

export { type CardCache, DEFAULT_CACHE_TTL_MS, MemoryCardCache } from './cache';
export {
  createScryfallClient,
  type ScryfallClient,
  type ScryfallClientOptions,
} from './client';
export { normalizeNameKey } from './names';
export {
  fetchPrintingArt,
  type ListedPrinting,
  listedPrintings,
  type PrintingArt,
  type PrintingArtFetch,
  type PrintingArtMap,
  printingArtFromCollection,
  printingArtMapSchema,
  printingArtOf,
  printingKey,
  sortedPrintingArt,
} from './printing-art';
export {
  createRequestQueue,
  type QueueFailure,
  type QueueOutcome,
  type QueueRequest,
  type QueueResponse,
  type RequestQueue,
  type RequestQueueOptions,
  type ScryfallFetch,
} from './queue';
export {
  COLLECTION_BATCH_SIZE,
  type FuzzyMatch,
  type RelatedCard,
  type ResolveFailure,
  type ResolveResult,
  relatedLookup,
} from './resolve';
export {
  type CardConversion,
  parseStoredCard,
  type ScryfallCard,
  scryfallCardSchema,
  scryfallCollectionSchema,
  toStoredCard,
} from './schema';
export {
  type CardSearch,
  createCardSearch,
  identityFilter,
  MAX_QUERY_LENGTH,
  narrowedQuery,
  SEARCH_PAGE_SIZE,
  type SearchOptions,
  type SearchResult,
} from './search';
export { roleHalfName, tokenKeywordWords, tokenSearchQuery } from './token-query';
