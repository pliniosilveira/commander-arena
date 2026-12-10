// The seats of a multiplayer table (ui/screens/lobby-model.ts, SPEC 4.5, issue 753) and the options of a game with several AI
// players and either kind of AI (precons/multiplayer.ts).
// SYNTHETIC: the decks here are made up; no card data is real.
import type { DeckConfig } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import type { PreconDeck } from '../src/precons/build';
import { multiplayerOptions } from '../src/precons/multiplayer';
import { MAX_SEATS, seatCount } from '../src/ui/screens/lobby-model';

describe('seats', () => {
  test('the host alone has three empty seats; an AI can be added to each empty seat', () => {
    expect(MAX_SEATS).toBe(4);
    expect(seatCount(0, 0)).toEqual({ used: 1, empty: 3, over: false });
    expect(seatCount(1, 1)).toEqual({ used: 3, empty: 1, over: false });
    expect(seatCount(0, 3)).toEqual({ used: 4, empty: 0, over: false });
    expect(seatCount(2, 1)).toEqual({ used: 4, empty: 0, over: false });
  });

  test('a friend who joins after the AIs filled the table makes it too full', () => {
    expect(seatCount(1, 3)).toEqual({ used: 5, empty: 0, over: true });
    expect(seatCount(3, 1).over).toBe(true);
  });
});

const deck = (id: string): Extract<PreconDeck, { ok: true }> =>
  ({
    ok: true,
    info: { id, name: `Deck ${id}`, decklist: `1 Synthetic ${id}` },
    deck: { cards: [], commanders: [] } as unknown as DeckConfig,
    replay: { name: `Deck ${id}`, decklist: `1 Synthetic ${id}` },
    images: [],
    printingArt: {},
  }) as unknown as Extract<PreconDeck, { ok: true }>;

const GUEST = {
  kind: 'guest' as const,
  name: 'Ana',
  replay: { name: 'Deck guest', decklist: '1 Synthetic guest' },
  deck: { cards: [], commanders: [] } as unknown as DeckConfig,
};

describe('the options of a game with several AIs', () => {
  const request = {
    seed: 7,
    hostName: 'Bea',
    host: deck('host'),
    others: [
      GUEST,
      { kind: 'ai' as const, deck: deck('one') },
      { kind: 'ai' as const, deck: deck('two') },
    ],
    kind: 'normal' as const,
    seatLabels: ['Bea', 'Ana', 'Deck one (AI)', 'Deck two (AI)'],
  };

  test('the host, then the others in turn order, friends as human seats; every deck has a record', () => {
    const options = multiplayerOptions(request);
    expect(options.opponents?.map((o) => o.human?.name ?? o.preconName)).toEqual([
      'Ana',
      'Deck one',
      'Deck two',
    ]);
    expect(options.replayDecks?.map((d) => d.name)).toEqual([
      'Deck host',
      'Deck guest',
      'Deck one',
      'Deck two',
    ]);
    expect(options.seatLabels).toEqual(request.seatLabels);
    expect(options.ai).toBe('normal');
  });

  test('an AI may sit before a friend: the seats follow the order the host chose', () => {
    const options = multiplayerOptions({
      ...request,
      others: [{ kind: 'ai', deck: deck('one') }, GUEST],
      seatLabels: ['Bea', 'Deck one (AI)', 'Ana'],
    });
    expect(
      options.opponents?.map((o) => (o.human === undefined ? o.preconName : o.human.name)),
    ).toEqual(['Deck one', 'Ana']);
    expect(options.replayDecks?.map((d) => d.name)).toEqual([
      'Deck host',
      'Deck one',
      'Deck guest',
    ]);
  });

  test('the kind of AI is the one chosen, for every AI seat', () => {
    expect(multiplayerOptions({ ...request, kind: 'claude' }).ai).toBe('claude');
  });
});
