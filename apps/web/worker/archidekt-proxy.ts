/**
 * The site's one server route (issue 308): it reads public Archidekt decks for the import screen. Archidekt's API answers a browser
 * page only on `http://localhost:3000` (its CORS header), so the page asks its own address and this route asks Archidekt.
 *
 * It forwards exactly three kinds of request, each checked before anything is sent, and nothing else:
 * - `GET /api/archidekt/deck/<id>`: one deck (`https://archidekt.com/api/decks/<id>/`).
 * - `GET /api/archidekt/user/<username>?page=<n>`: one page of a player's public decks (`/api/decks/v3/?ownerUsername=<username>`).
 * - `GET /api/archidekt/folder/<id>?page=<n>`: one page of a folder, its decks and subfolders (`/api/decks/folders/<id>/`).
 *
 * The answer gets no CORS header, so another site's page cannot use the route. Pure: the fetch is passed in, so the Worker
 * (`index.ts`), the Vite dev server (`vite.config.ts`) and the tests run the same code.
 */

export const ARCHIDEKT_PREFIX = '/api/archidekt/';

const ARCHIDEKT_API = 'https://archidekt.com/api';

/** A deck or folder id: digits only, as Archidekt's links have them. */
const DECK_ID = /^[1-9]\d{0,9}$/;

/** A username: letters, digits, `_`, `.` and `-`, as Archidekt's player links have them. */
const USERNAME = /^[A-Za-z0-9_.-]{1,40}$/;

/** A player with more decks than this many pages of 50 is read only up to here. */
export const MAX_PAGES = 20;

const PAGE_SIZE = 50;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

function refuse(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** The Archidekt URL a request of the route stands for, or the reason it is refused. */
export function archidektTarget(url: URL): string | { readonly refused: string } {
  const rest = url.pathname.slice(ARCHIDEKT_PREFIX.length).split('/');
  const [kind, value, ...extra] = rest;
  if (extra.some((part) => part !== '') || value === undefined) return { refused: 'unknown path' };
  if (kind === 'deck') {
    if (!DECK_ID.test(value)) return { refused: 'not a deck id' };
    return `${ARCHIDEKT_API}/decks/${value}/`;
  }
  const page = url.searchParams.get('page') ?? '1';
  if (!/^\d{1,2}$/.test(page) || Number(page) < 1 || Number(page) > MAX_PAGES)
    return { refused: 'not a page number' };
  if (kind === 'folder') {
    if (!DECK_ID.test(value)) return { refused: 'not a folder id' };
    return `${ARCHIDEKT_API}/decks/folders/${value}/?page=${page}`;
  }
  if (kind === 'user') {
    let name: string;
    try {
      name = decodeURIComponent(value);
    } catch {
      return { refused: 'not a username' };
    }
    if (!USERNAME.test(name)) return { refused: 'not a username' };
    return `${ARCHIDEKT_API}/decks/v3/?ownerUsername=${encodeURIComponent(name)}&pageSize=${PAGE_SIZE}&page=${page}`;
  }
  return { refused: 'unknown path' };
}

/** Answers a request of the route: Archidekt's answer, status and JSON body, or a refusal. */
export async function handleArchidekt(request: Request, fetchFn: Fetch): Promise<Response> {
  if (request.method !== 'GET') return refuse(405, 'only GET');
  const target = archidektTarget(new URL(request.url));
  if (typeof target !== 'string') return refuse(400, target.refused);
  let answer: Response;
  try {
    answer = await fetchFn(target, {
      headers: { accept: 'application/json', 'user-agent': 'commander-arena deck import' },
      // A redirect is not followed (the Workers runtime has no `redirect: 'error'`): it has no JSON body, so it is refused below.
      redirect: 'manual',
    });
  } catch {
    return refuse(502, 'Archidekt could not be reached');
  }
  const type = answer.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    return refuse(answer.ok ? 502 : answer.status, `Archidekt answered ${answer.status}`);
  }
  return new Response(answer.body, {
    status: answer.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // A deck changes rarely within a minute; a short cache keeps a repeated import from asking again.
      'cache-control': answer.ok ? 'public, max-age=60' : 'no-store',
    },
  });
}
