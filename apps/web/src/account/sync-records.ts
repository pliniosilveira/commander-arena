/** The records of the decks between this browser and the account (issue 1222): the games it lacks go up, those we lack come down. */
import {
  type DeckGame,
  type DeckList,
  GAME_LIMITS,
  GAMES_BODY_BYTES,
  type GamesUpload,
  listId,
  readDeckGame,
  readDeckList,
} from '../../worker/accounts/deck-game-rules';
import type { DeckRecords } from '../records/record-store';
import type { AccountApi } from './api';

/** Uploads the server accepts: at most `perRequest` games each, every one with the lists it needs, well under the body limit. */
export function gameUploads({ games, lists }: GamesUpload): GamesUpload[] {
  const known = new Map(lists.map((list) => [listId(list.deckId, list.key), list]));
  const parts: GamesUpload[] = [];
  let part: DeckGame[] = [];
  let named = new Map<string, DeckList>();
  let bytes = 0;
  const close = () => {
    if (part.length > 0) parts.push({ games: part, lists: [...named.values()] });
    part = [];
    named = new Map();
    bytes = 0;
  };
  for (const game of games) {
    const id = listId(game.deckId, game.listKey);
    const list = known.get(id);
    if (list === undefined) continue;
    const size = 400 + (named.has(id) ? 0 : list.cards.length * 3);
    if (part.length >= GAME_LIMITS.perRequest || bytes + size > GAMES_BODY_BYTES * 0.75) close();
    part.push(game);
    named.set(id, list);
    bytes += size;
  }
  close();
  return parts;
}

/** `live`: the decks the player has. A game of a deck deleted meanwhile is not sent. */
export async function syncRecords(
  api: Pick<AccountApi, 'getGames' | 'putGames'>,
  records: DeckRecords,
  live: ReadonlySet<string>,
  now: number,
): Promise<void> {
  const unsent = await records.unsent();
  const uploads = gameUploads({
    // What the server would refuse stays on this device, so it does not hold back the rest.
    games: unsent.games.filter(
      (game) =>
        (live.has(game.deckId) || game.deckId.startsWith('precon:')) &&
        !('refused' in readDeckGame(game, now)),
    ),
    lists: unsent.lists.filter((list) => !('refused' in readDeckList(list))),
  });
  for (const upload of uploads) await api.putGames(upload);
  // The games just sent come back too: that is how this device learns the account has them.
  for (let more = true; more; ) {
    const page = await api.getGames(await records.cursor());
    await records.apply(page);
    more = page.more;
  }
}
