// Borderland Explorer (Nature's Vengeance, issue 208): "When this creature enters, each player may discard a card. Each player who discarded a card this way may search their library for
// a basic land card, reveal it, put it into their hand, then shuffle." A REAL card of the golden corpus read through the grammar only (no override), played with the scenario DSL on
// three seats. Pins: CR 608.2d and 101.4 (the players decide in turn order), CR 701.9 (only a player who discarded may search), CR 701.23i (the players who search do so together: the
// cards found are put in the hands at the end), CR 701.20a (revealed), CR 701.24 (only a player who searched shuffles).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const EXPLORER = real('Borderland Explorer');
const NAME = EXPLORER.name;
const FILLER = Array.from({ length: 8 }, () => 'Plains');

/** Three seats; seat 0 casts the Explorer. Each library holds a Forest (`<n>f`), then Plains: the Forest is the only basic land of its kind, found by choice, the Plains are the rest. */
const game = (hands: readonly (readonly string[])[]): ScenarioGame => {
  const b = scenario({ seats: 3 }).define(EXPLORER);
  for (const seat of [0, 1, 2]) {
    const s = b.seat(seat);
    if (seat === 0) s.hand(NAME).pool('GGGG');
    for (const card of hands[seat] ?? []) s.hand(card);
    s.library('Forest', { label: `${seat}f` });
    s.library(...FILLER);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};
const zone = (g: ScenarioGame, label: string) => g.state.objects[g.id(label)]?.zone;

const enter = (g: ScenarioGame) => {
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  g.passAll();
};

describe('the card read', () => {
  test('supported by the grammar, valid, and the second sentence a group search of the players who discarded', () => {
    expect(validateCard(EXPLORER)).toEqual([]);
    const trigger = EXPLORER.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'playersMay', players: { kind: 'eachPlayer' }, effect: { kind: 'discard' } },
          {
            kind: 'search',
            player: { kind: 'discardedThisWay' },
            optional: true,
            max: 1,
            destinations: [{ zone: 'hand', count: 1 }],
            reveal: true,
            shuffle: true,
          },
        ],
      },
    });
  });
});

describe('Borderland Explorer (CR 608.2d, 101.4, 701.9, 701.23i, 701.24)', () => {
  test('each player who discarded may search; the lands go to the hands together at the end', () => {
    const g = game([[], ['Grizzly Bears'], ['Giant Spider']]);
    enter(g);
    // Seat 0 has no card in hand (the Explorer is on the battlefield): it is asked, declines, and so never searches.
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(2).accept();
    // Each has one card in hand, so it is discarded with no choice. Seats 1 and 2 discarded: each is asked whether to search, in turn order.
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    const mark = g.mark();
    g.act(1).chooseCards('1f');
    expect(zone(g, '1f')).toBe('library');
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.act(2).chooseCards('2f');
    // The two searches are revealed and shuffled once each, after both players chose (CR 701.23i, 701.20a, 701.24).
    const kinds = g.eventsSince(mark).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'cardsRevealed')).toHaveLength(2);
    expect(kinds.filter((k) => k === 'libraryShuffled')).toHaveLength(2);
    expect(zone(g, '1f')).toBe('hand');
    expect(zone(g, '2f')).toBe('hand');
    expect(zone(g, '0f')).toBe('library');
    g.expect.invariants();
  });

  test('a player who declined to discard may not search, one who discarded and declines the search keeps the library', () => {
    const g = game([['Forest'], ['Grizzly Bears'], ['Giant Spider']]);
    enter(g);
    g.act(0).accept();
    g.act(1).decline();
    g.act(2).accept();
    // Seats 0 and 2 discarded; seat 1 did not and is never asked to search.
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    const mark = g.mark();
    g.act(2).chooseCards('2f');
    // Only the player who searched revealed a card and shuffled (CR 701.20a, 701.24).
    const kinds = g.eventsSince(mark).map((e) => e.kind);
    expect(kinds.filter((k) => k === 'cardsRevealed')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'libraryShuffled')).toHaveLength(1);
    expect(zone(g, '2f')).toBe('hand');
    expect(zone(g, '0f')).toBe('library');
    expect(zone(g, '1f')).toBe('library');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.invariants();
  });
});

describe('"their library" is read only where the players asked are the ones who search', () => {
  const read = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Searcher',
        manaCost: '{1}{G}',
        typeLine: 'Creature — Elf',
        oracleText: `When SYNTHETIC Searcher enters, ${text}`,
        power: '1',
        toughness: '1',
      }),
    );
  const triggerEffect = (card: ReturnType<typeof read>) =>
    card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');

  test('with no player asked, "their" has no one to name: unsupported', () => {
    expect(
      read(
        'search their library for a basic land card, reveal it, put it into their hand, then shuffle.',
      ).support.status,
    ).toBe('unsupported');
  });

  test('"each player may search their library ..." is the group search of every player, optional', () => {
    const card = read(
      'each player may search their library for a basic land card, reveal it, put it into their hand, then shuffle.',
    );
    expect(card.support.status).toBe('supported');
    expect(triggerEffect(card)).toMatchObject({
      effect: {
        kind: 'search',
        player: { kind: 'eachPlayer' },
        optional: true,
        destinations: [{ zone: 'hand', count: 1 }],
        reveal: true,
        shuffle: true,
      },
    });
  });

  test('a card put into your hand, not theirs, after the players are asked: unsupported', () => {
    expect(
      read(
        'each player may search their library for a basic land card, reveal it, put it into your hand, then shuffle.',
      ).support.status,
    ).toBe('unsupported');
  });

  test('with an "if they don\'t" sentence each player is asked on their own (playersMay), not searched together', () => {
    const card = read(
      "each player may search their library for a basic land card, put it onto the battlefield, then shuffle. If they don't, they lose 1 life.",
    );
    expect(card.support.status).toBe('supported');
    expect(triggerEffect(card)).toMatchObject({
      effect: { kind: 'playersMay', runsAs: 'chooser', otherwise: { kind: 'loseLife' } },
    });
  });
});
