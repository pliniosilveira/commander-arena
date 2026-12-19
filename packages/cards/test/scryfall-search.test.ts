/** The deck builder's card search (issue 1174). Every response is SYNTHETIC; see scryfall-helpers.ts. */
import { describe, expect, test } from 'vitest';
import {
  createCardSearch,
  identityFilter,
  MemoryCardCache,
  narrowedQuery,
  type ScryfallFetch,
} from '../src/scryfall';
import {
  createFakeClock,
  createFakeFetch,
  type Handler,
  jsonResponse,
  syntheticCard,
} from './scryfall-helpers';

function setup(handler: Handler) {
  const clock = createFakeClock();
  const http = createFakeFetch(clock, handler);
  const cache = new MemoryCardCache({ now: clock.now });
  const client = createCardSearch({
    fetch: http.fetch as ScryfallFetch,
    now: clock.now,
    sleep: clock.sleep,
    cache,
  });
  return { clock, http, client, cache };
}

describe('the search query', () => {
  test('is narrowed to the color identity and to Commander-legal cards', () => {
    expect(identityFilter(['B', 'G'])).toBe('id<=bg');
    expect(identityFilter([])).toBe('id<=c');
    expect(narrowedQuery('o:sacrifice t:creature', ['B', 'G'])).toBe(
      '(o:sacrifice t:creature) id<=bg f:commander',
    );
    expect(narrowedQuery('  ', ['R'])).toBe('id<=r f:commander');
  });

  test('a query cannot widen the identity: an "or" stays inside the parentheses', () => {
    expect(narrowedQuery('t:dragon or id:wubrg', ['R'])).toBe(
      '(t:dragon or id:wubrg) id<=r f:commander',
    );
  });
});

describe('search', () => {
  test('asks for one card per Oracle text, most popular first, and returns the cards', async () => {
    const { clock, http, client, cache } = setup(() =>
      jsonResponse({
        object: 'list',
        total_cards: 2,
        has_more: false,
        data: [syntheticCard('Synthetic Ramp One'), syntheticCard('Synthetic Ramp Two')],
      }),
    );
    const result = await clock.run(client.search('t:artifact', { identity: ['G'] }));
    expect(result.failure).toBeUndefined();
    expect(result.cards.map((c) => c.name)).toEqual(['Synthetic Ramp One', 'Synthetic Ramp Two']);
    expect(result.total).toBe(2);
    expect(result.hasMore).toBe(false);
    const url = new URL(http.calls[0]?.url ?? '');
    expect(url.pathname).toBe('/cards/search');
    expect(url.searchParams.get('q')).toBe('(t:artifact) id<=g f:commander');
    expect(url.searchParams.get('order')).toBe('edhrec');
    expect(url.searchParams.get('unique')).toBe('cards');
    expect(url.searchParams.get('page')).toBe('1');
    expect(await cache.get('synthetic ramp one')).toBeDefined();
  });

  test('a search with no match is empty, not a failure', async () => {
    const { clock, client } = setup(() =>
      jsonResponse(
        {
          object: 'error',
          status: 404,
          code: 'not_found',
          details: 'Your query didn’t match any cards.',
        },
        404,
      ),
    );
    const result = await clock.run(client.search('o:nothing', { identity: ['W'] }));
    expect(result).toEqual({ cards: [], total: 0, hasMore: false });
  });

  test('a bad query comes back as a failure with Scryfall’s words', async () => {
    const { clock, client } = setup(() =>
      jsonResponse(
        {
          object: 'error',
          status: 400,
          code: 'bad_request',
          details: 'Synthetic syntax complaint.',
        },
        400,
      ),
    );
    const result = await clock.run(client.search('o:(', { identity: ['W'], page: 2 }));
    expect(result.failure).toBe('HTTP 400: Synthetic syntax complaint.');
    expect(result.cards).toEqual([]);
  });

  test('refuses an over-long query without a request', async () => {
    const { clock, http, client } = setup(() => jsonResponse({}));
    const result = await clock.run(client.search('x'.repeat(501), { identity: [] }));
    expect(result.failure).toContain('longer than 500');
    expect(http.calls).toHaveLength(0);
  });
});
