/** A guest's page knows which of its decks it plays, for the deck's record (issue 1222). SYNTHETIC names and lists. */
import { afterEach, expect, test, vi } from 'vitest';
import type { GuestGame } from '../src/net/guest-client';
import { GuestMultiplayer } from '../src/net/multiplayer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the options of a table’s game name the guest’s own deck, unless the game goes on with another', () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'WebSocket',
    class {
      addEventListener() {}
      close() {}
      send() {}
    },
  );
  const guest = new GuestMultiplayer({
    tableId: 'synthetic-table',
    versions: { engine: 0, parser: 0, build: 'x' } as never,
    fetch: async () => new Response('{}'),
    location: { protocol: 'https:', host: 'table.test' },
    now: () => 0,
    storage: null,
  });
  const game = (deck: string) =>
    ({
      seat: 1,
      seats: [
        { name: 'Bea', deck: 'Host deck' },
        { name: 'Ana', deck },
      ],
    }) as unknown as GuestGame;

  expect(guest.optionsOf(game('Mine')).ownDeck).toBeUndefined();
  guest.join('Ana', { name: 'Mine', decklist: '1 Plains' }, 'saved:deck-a');
  expect(guest.optionsOf(game('Mine')).ownDeck).toEqual({
    pick: 'saved:deck-a',
    decklist: '1 Plains',
  });
  expect(guest.optionsOf(game('Another')).ownDeck).toBeUndefined();
  guest.changeDeck({ name: 'Another', decklist: '1 Swamp' }, 'zombies');
  expect(guest.optionsOf(game('Another')).ownDeck?.pick).toBe('zombies');
  guest.leave();
});
