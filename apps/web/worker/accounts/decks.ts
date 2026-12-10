/**
 * `GET /api/decks` and `PUT /api/decks`: the signed-in player's decks.
 *
 * GET answers every record, tombstones included. PUT takes `{ decks: SyncDeck[] }`, keeps for each id the newer of the stored and
 * the sent version (`isNewer`, `deck-rules.ts`), and answers every record after the merge, so the page learns in the same trip what
 * another device changed. A sent version that loses is ignored, not refused: the page applies the answer and ends on the winner.
 */
import { DECK_LIMITS, isNewer, readSyncDeck, type SyncDeck } from './deck-rules';
import { type AccountsConfig, json, refuse } from './http';

export async function listDecks(config: AccountsConfig, userId: string): Promise<Response> {
  return json(200, { decks: await config.db.listDecks(userId) });
}

/** The decks of an upload, or why it is refused. */
async function readUpload(
  request: Request,
  now: number,
): Promise<readonly SyncDeck[] | { readonly status: number; readonly refused: string }> {
  if (!(request.headers.get('content-type') ?? '').includes('application/json'))
    return { status: 415, refused: 'send JSON' };
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > DECK_LIMITS.bodyBytes) return { status: 413, refused: 'the upload is too large' };
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > DECK_LIMITS.bodyBytes)
    return { status: 413, refused: 'the upload is too large' };
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { status: 400, refused: 'not JSON' };
  }
  const list = (body as { decks?: unknown } | null)?.decks;
  if (!Array.isArray(list)) return { status: 400, refused: 'no "decks" list' };
  if (list.length > DECK_LIMITS.perRequest)
    return { status: 413, refused: `at most ${DECK_LIMITS.perRequest} decks at a time` };
  const decks: SyncDeck[] = [];
  const ids = new Set<string>();
  for (const value of list) {
    const deck = readSyncDeck(value, now);
    if ('refused' in deck) return { status: 400, refused: deck.refused };
    if (ids.has(deck.id)) return { status: 400, refused: `deck ${deck.id} is sent twice` };
    ids.add(deck.id);
    decks.push(deck);
  }
  return decks;
}

export async function putDecks(
  config: AccountsConfig,
  userId: string,
  request: Request,
): Promise<Response> {
  const upload = await readUpload(request, config.now());
  if ('refused' in upload) return refuse(upload.status, upload.refused);

  const stored = new Map((await config.db.listDecks(userId)).map((deck) => [deck.id, deck]));
  const winners = upload.filter((deck) => {
    const known = stored.get(deck.id);
    // A tombstone of a deck never stored here has nothing to delete.
    return known === undefined ? !deck.deleted : isNewer(deck, known);
  });
  const merged = new Map(stored);
  for (const deck of winners) merged.set(deck.id, deck);
  const all = [...merged.values()];
  if (all.filter((deck) => !deck.deleted).length > DECK_LIMITS.liveDecks)
    return refuse(413, `an account keeps at most ${DECK_LIMITS.liveDecks} decks`);
  if (all.length > DECK_LIMITS.records)
    return refuse(413, `an account keeps at most ${DECK_LIMITS.records} deck records`);
  if (winners.length > 0) await config.db.putDecks(userId, winners);
  return json(200, { decks: all });
}
