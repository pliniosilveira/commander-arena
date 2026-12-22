/**
 * `GET /api/deck-games?after=<cursor>` and `PUT /api/deck-games`: the finished games of the signed-in player's decks (issue 1222).
 *
 * GET answers the games after a cursor (0: from the first) with the card lists they name, a page at a time. PUT takes
 * `{ games, lists }`, where every game's list is in the same upload; games the account has already are skipped, so sending an
 * upload twice changes nothing.
 */
import { type Refusal, readJson } from './body';
import {
  type DeckGame,
  type DeckList,
  GAME_LIMITS,
  GAMES_BODY_BYTES,
  type GamesUpload,
  listId,
  readDeckGame,
  readDeckList,
} from './deck-game-rules';
import { type AccountsConfig, json, refuse } from './http';

export async function listDeckGames(
  config: AccountsConfig,
  userId: string,
  after: string | null,
): Promise<Response> {
  const cursor = Number(after ?? '0');
  if (!Number.isSafeInteger(cursor) || cursor < 0) return refuse(400, 'the cursor is not valid');
  return json(200, await config.db.listDeckGames(userId, cursor, GAME_LIMITS.perPage));
}

async function readUpload(request: Request, now: number): Promise<GamesUpload | Refusal> {
  const read = await readJson(request, GAMES_BODY_BYTES);
  if ('refused' in read) return read;
  const sent = read.body as { games?: unknown; lists?: unknown } | null;
  if (!Array.isArray(sent?.games) || !Array.isArray(sent.lists))
    return { status: 400, refused: 'no "games" and "lists"' };
  if (sent.games.length > GAME_LIMITS.perRequest || sent.lists.length > GAME_LIMITS.perRequest)
    return { status: 413, refused: `at most ${GAME_LIMITS.perRequest} games at a time` };
  const lists = new Map<string, DeckList>();
  for (const value of sent.lists) {
    const list = readDeckList(value);
    if ('refused' in list) return { status: 400, refused: list.refused };
    lists.set(listId(list.deckId, list.key), list);
  }
  const games = new Map<string, DeckGame>();
  const used = new Set<string>();
  for (const value of sent.games) {
    const game = readDeckGame(value, now);
    if ('refused' in game) return { status: 400, refused: game.refused };
    const list = listId(game.deckId, game.listKey);
    if (!lists.has(list)) return { status: 400, refused: `game ${game.id}: its list is not sent` };
    used.add(list);
    games.set(game.id, game);
  }
  if (used.size < lists.size) return { status: 400, refused: 'a list belongs to no game' };
  return { games: [...games.values()], lists: [...lists.values()] };
}

export async function putDeckGames(
  config: AccountsConfig,
  userId: string,
  request: Request,
): Promise<Response> {
  const upload = await readUpload(request, config.now());
  if ('refused' in upload) return refuse(upload.status, upload.refused);
  if (upload.games.length > 0) {
    const kept = await config.db.countDeckGames(userId);
    if (
      kept.games + upload.games.length > GAME_LIMITS.games ||
      kept.lists + upload.lists.length > GAME_LIMITS.lists
    )
      return refuse(413, 'the record of this account is full');
    await config.db.addDeckGames(userId, upload);
  }
  return json(200, { ok: true });
}
