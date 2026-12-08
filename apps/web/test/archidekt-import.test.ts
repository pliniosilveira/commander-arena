/**
 * Import from an Archidekt link (issue 308): the site's route forwards only a deck or a player's deck list, and the page reads links,
 * fetches through the route, names the decks and marks those that would replace a saved deck. Answers are SYNTHETIC, shaped like
 * Archidekt's; no network.
 */
import { describe, expect, test } from 'vitest';
import {
  fetchArchidektDeck,
  fetchArchidektPlayer,
  parseArchidektLink,
  planArchidektImport,
  savedDeckStatus,
} from '../src/import/archidekt';
import { archidektTarget, handleArchidekt } from '../worker/archidekt-proxy';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const at = (path: string) => new URL(`https://site.example${path}`);

describe('the route', () => {
  test('a deck id and a username become Archidekt API URLs', () => {
    expect(archidektTarget(at('/api/archidekt/deck/28084710'))).toBe(
      'https://archidekt.com/api/decks/28084710/',
    );
    expect(archidektTarget(at('/api/archidekt/user/maigc.p-1_x?page=2'))).toBe(
      'https://archidekt.com/api/decks/v3/?ownerUsername=maigc.p-1_x&pageSize=50&page=2',
    );
  });

  test('anything else is refused before a request is sent', () => {
    for (const path of [
      '/api/archidekt/deck/0',
      '/api/archidekt/deck/12a',
      '/api/archidekt/deck/1/cards',
      '/api/archidekt/deck/..%2Fusers',
      '/api/archidekt/user/a%26b',
      '/api/archidekt/user/%E0%A4%A',
      '/api/archidekt/user/name?page=0',
      '/api/archidekt/user/name?page=21',
      '/api/archidekt/user/name?page=1x',
      '/api/archidekt/folders/3',
      '/api/archidekt/',
    ]) {
      expect(archidektTarget(at(path)), path).toHaveProperty('refused');
    }
  });

  test('forwards a GET with its status and JSON body, without a CORS header; refuses a POST and a page that is not JSON', async () => {
    const asked: string[] = [];
    const ok = await handleArchidekt(
      new Request('https://site.example/api/archidekt/deck/7'),
      (url) => {
        asked.push(url);
        return Promise.resolve(json({ name: 'Deck' }));
      },
    );
    expect(asked).toEqual(['https://archidekt.com/api/decks/7/']);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ name: 'Deck' });
    expect(ok.headers.get('access-control-allow-origin')).toBeNull();

    const missing = await handleArchidekt(
      new Request('https://site.example/api/archidekt/deck/8'),
      () => Promise.resolve(json({ detail: 'Not found.' }, 404)),
    );
    expect(missing.status).toBe(404);

    const never = () => Promise.reject(new Error('must not be called'));
    const post = await handleArchidekt(
      new Request('https://site.example/api/archidekt/deck/7', { method: 'POST' }),
      never,
    );
    expect(post.status).toBe(405);
    const bad = await handleArchidekt(
      new Request('https://site.example/api/archidekt/deck/x'),
      never,
    );
    expect(bad.status).toBe(400);

    const html = await handleArchidekt(
      new Request('https://site.example/api/archidekt/deck/9'),
      () =>
        Promise.resolve(
          new Response('<html>challenge</html>', { headers: { 'content-type': 'text/html' } }),
        ),
    );
    expect(html.status).toBe(502);
  });
});

describe('parseArchidektLink', () => {
  test('a deck link, a player page and an owner search', () => {
    expect(parseArchidektLink('https://archidekt.com/decks/28084710/vravra_vraska')).toEqual({
      kind: 'deck',
      id: 28084710,
    });
    expect(parseArchidektLink(' archidekt.com/decks/123 ')).toEqual({ kind: 'deck', id: 123 });
    expect(parseArchidektLink('https://www.archidekt.com/decks/5/')).toEqual({
      kind: 'deck',
      id: 5,
    });
    expect(parseArchidektLink('https://archidekt.com/u/maigcplinio')).toEqual({
      kind: 'user',
      username: 'maigcplinio',
    });
    expect(
      parseArchidektLink(
        'https://archidekt.com/search/decks?ownerUsername=maigcplinio&orderBy=-createdAt',
      ),
    ).toEqual({ kind: 'user', username: 'maigcplinio' });
  });

  test('other sites and other pages are not links it reads', () => {
    for (const text of [
      '',
      'https://moxfield.com/decks/abc',
      'https://archidekt.com.evil.example/decks/1',
      'https://archidekt.com/decks/abc',
      'https://archidekt.com/folders/1',
      '1 Sol Ring',
    ]) {
      expect(parseArchidektLink(text), text).toBeNull();
    }
  });
});

describe('fetching through the route', () => {
  const deckAnswer = {
    name: 'Vravra - Vraska',
    cards: [
      {
        quantity: 1,
        categories: ['Commander'],
        card: { oracleCard: { name: 'Vraska, Golgari Queen' } },
      },
      { quantity: 99, categories: ['Land'], card: { oracleCard: { name: 'Swamp' } } },
    ],
  };

  test('a deck becomes its name and list', async () => {
    const deck = await fetchArchidektDeck(3, (url) => {
      expect(url).toBe('/api/archidekt/deck/3');
      return Promise.resolve(json(deckAnswer));
    });
    expect(deck.name).toBe('Vravra - Vraska');
    expect(deck.text).toContain('Commander\n1x Vraska, Golgari Queen');
  });

  test('a private deck, an error of the route and a site without the route say so in words', async () => {
    await expect(fetchArchidektDeck(3, () => Promise.resolve(json({}, 404)))).rejects.toThrow(
      /private or does not exist/,
    );
    await expect(
      fetchArchidektDeck(3, () =>
        Promise.resolve(json({ error: 'Archidekt could not be reached' }, 502)),
      ),
    ).rejects.toThrow(/Archidekt could not be reached/);
    await expect(
      fetchArchidektDeck(3, () =>
        Promise.resolve(
          new Response('Not found', { status: 404, headers: { 'content-type': 'text/html' } }),
        ),
      ),
    ).rejects.toThrow(/needs the site’s own server/);
  });

  test("a player's decks are read page by page until no page follows", async () => {
    const asked: string[] = [];
    const decks = await fetchArchidektPlayer('someone', (url) => {
      asked.push(url);
      return Promise.resolve(
        url.endsWith('page=1')
          ? json({ next: 'page2', results: [{ id: 1, name: 'One' }] })
          : json({ next: null, results: [{ id: 2, name: 'Two' }] }),
      );
    });
    expect(asked).toEqual([
      '/api/archidekt/user/someone?page=1',
      '/api/archidekt/user/someone?page=2',
    ]);
    expect(decks).toEqual([
      { id: 1, name: 'One' },
      { id: 2, name: 'Two' },
    ]);
  });
});

describe('planArchidektImport', () => {
  test('marks a deck whose name is saved, and numbers two decks of the import with one name', () => {
    const plan = planArchidektImport(
      [
        { id: 1, name: 'Refri', text: 'a' },
        { id: 2, name: 'Vraska', text: 'b' },
        { id: 3, name: 'Vraska', text: 'c' },
        { id: 4, name: '  ', text: 'd' },
      ],
      [{ name: 'Refri' }, { name: 'Vraska (2)' }],
    );
    expect(plan.map((d) => [d.name, d.clash])).toEqual([
      ['Refri', true],
      ['Vraska', false],
      ['Vraska (2)', true],
      ['Archidekt deck 4', false],
    ]);
  });
});

describe('savedDeckStatus', () => {
  const report = { playable: false, notFound: [], fuzzy: [], commanders: [], validation: null };
  test('ready, or what to fix', () => {
    expect(savedDeckStatus({ ...report, playable: true })).toBe('Saved, ready to play.');
    expect(savedDeckStatus(report)).toBe('Saved; open it to fix: no commander marked.');
    expect(
      savedDeckStatus({
        ...report,
        notFound: [{} as never, {} as never],
        commanders: [{} as never],
        validation: {
          ok: false,
          issues: [
            { severity: 'error', code: 'deck-size', message: 'The deck has 98 cards.', cards: [] },
          ],
        },
      }),
    ).toBe('Saved; open it to fix: 2 card names not found; The deck has 98 cards.');
  });
});
