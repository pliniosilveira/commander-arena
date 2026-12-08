/**
 * Import from an Archidekt link (issue 308): the site's route forwards only a deck or a player's deck list, and the page reads links,
 * fetches through the route, names the decks and marks those that would replace a saved deck. Answers are SYNTHETIC, shaped like
 * Archidekt's; no network.
 */
import { describe, expect, test } from 'vitest';
import {
  fetchArchidektDeck,
  fetchArchidektFolder,
  fetchArchidektPlayer,
  MAX_FOLDERS,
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
    expect(archidektTarget(at('/api/archidekt/folder/1485139'))).toBe(
      'https://archidekt.com/api/decks/folders/1485139/?page=1',
    );
    expect(archidektTarget(at('/api/archidekt/folder/7?page=3'))).toBe(
      'https://archidekt.com/api/decks/folders/7/?page=3',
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
      '/api/archidekt/folder/0',
      '/api/archidekt/folder/x1',
      '/api/archidekt/folder/3/decks',
      '/api/archidekt/folder/3?page=99',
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
    expect(parseArchidektLink('https://archidekt.com/folders/1485139')).toEqual({
      kind: 'folder',
      id: 1485139,
    });
    expect(parseArchidektLink('archidekt.com/folders/9/')).toEqual({ kind: 'folder', id: 9 });
  });

  test('other sites and other pages are not links it reads', () => {
    for (const text of [
      '',
      'https://moxfield.com/decks/abc',
      'https://archidekt.com.evil.example/decks/1',
      'https://archidekt.com/decks/abc',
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

describe('reading a folder', () => {
  const folder = (
    name: string,
    decks: [number, string][],
    subfolders: [number, string, boolean?][] = [],
    next: string | null = null,
  ) =>
    json({
      name,
      private: false,
      decks: decks.map(([id, n]) => ({ id, name: n })),
      subfolders: subfolders.map(([id, n, hidden]) => ({ id, name: n, private: hidden === true })),
      next,
    });

  test('the decks of the folder, its pages and its public subfolders, each deck once; an unreadable subfolder is skipped', async () => {
    const asked: string[] = [];
    const result = await fetchArchidektFolder(1, (url) => {
      asked.push(url);
      const answers: Record<string, Response> = {
        '/api/archidekt/folder/1?page=1': folder(
          'Home',
          [[10, 'A']],
          [
            [2, 'Paper'],
            [3, 'Gone'],
            [4, 'Secret', true],
          ],
          'more',
        ),
        '/api/archidekt/folder/1?page=2': folder('Home', [[11, 'B']]),
        '/api/archidekt/folder/2?page=1': folder(
          'Paper',
          [
            [12, 'C'],
            [10, 'A'],
          ],
          [[1, 'Home']],
        ),
        '/api/archidekt/folder/3?page=1': json(
          { error: 'Folder matching query does not exist.' },
          400,
        ),
      };
      return Promise.resolve(answers[url] ?? json({}, 500));
    });
    expect(result).toEqual({
      name: 'Home',
      decks: [
        { id: 10, name: 'A' },
        { id: 11, name: 'B' },
        { id: 12, name: 'C' },
      ],
      truncated: false,
    });
    // The private subfolder is never asked for, and the loop back to Home is not followed.
    expect(asked).not.toContain('/api/archidekt/folder/4?page=1');
    expect(asked.filter((u) => u.startsWith('/api/archidekt/folder/1?'))).toHaveLength(2);
  });

  test('the folder of the link must be readable', async () => {
    await expect(
      fetchArchidektFolder(9, () =>
        Promise.resolve(json({ error: 'Folder matching query does not exist.' }, 400)),
      ),
    ).rejects.toThrow('Could not read this folder: Folder matching query does not exist.');
  });

  test(`at most ${MAX_FOLDERS} folders are read, and the rest is said to be left out`, async () => {
    let asked = 0;
    const result = await fetchArchidektFolder(1, (url) => {
      asked += 1;
      const id = Number(/folder\/(\d+)/.exec(url)?.[1]);
      return Promise.resolve(
        folder(
          `F${id}`,
          [[1000 + id, `D${id}`]],
          [
            [id * 2, 'a'],
            [id * 2 + 1, 'b'],
          ],
        ),
      );
    });
    expect(asked).toBe(MAX_FOLDERS);
    expect(result.decks).toHaveLength(MAX_FOLDERS);
    expect(result.truncated).toBe(true);
  });
});
