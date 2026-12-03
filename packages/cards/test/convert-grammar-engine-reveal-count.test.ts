// Lorehold Legacies deck: Audacious Reshapers. "{T}, Sacrifice an artifact: Reveal cards from the top of your library until you reveal an artifact card. Put that card onto the battlefield
// and the rest on the bottom of your library in a random order. This creature deals damage to you equal to the number of cards revealed this way." (CR 701.20a reveal, 401.4 library
// order, 608.2c "this way", 608.2h last-known information of the source, 120.3 damage to a player, 602.2 activation costs). The card is a SYNTHETIC stand-in carrying the Oracle text of
// the real card (the golden corpus holds the real one), read through the grammar only and played through applyAction. CR text unverified (absent).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const TEXT =
  '{T}, Sacrifice an artifact: Reveal cards from the top of your library until you reveal an artifact card. Put that card onto the battlefield and the rest on the bottom of your library in a random order. This creature deals damage to you equal to the number of cards revealed this way.';

const RESHAPERS = parsed('SYNTHETIC Parsed Reshapers', 'Creature — Human Artificer', TEXT, {
  manaCost: '{2}{R}',
  power: '3',
  toughness: '3',
  colors: ['R'],
});
const OUTLET = parsed('SYNTHETIC Parsed Fodder', 'Artifact', '', { manaCost: '{1}' });
const TRINKET = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '', { manaCost: '{2}' });
const BEAR_A = parsed('SYNTHETIC Parsed Bear A', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const BEAR_B = parsed('SYNTHETIC Parsed Bear B', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const BEAR_C = parsed('SYNTHETIC Parsed Bear C', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const ISLE = parsed('SYNTHETIC Parsed Isle', 'Land', '', {});
const SHOCK = parsed('SYNTHETIC Parsed Bolt', 'Instant', '~ deals 3 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});

const game = (library: readonly string[], seed = 1, extra: readonly string[] = []) =>
  scenario()
    .seed(seed)
    .define(RESHAPERS)
    .define(OUTLET)
    .define(TRINKET)
    .define(BEAR_A)
    .define(BEAR_B)
    .define(BEAR_C)
    .define(SHOCK)
    .define(ISLE)
    .seat(0)
    .battlefield(RESHAPERS.name, OUTLET.name, ...extra)
    .library(...library)
    .seat(1)
    .battlefield('Mountain')
    .hand(SHOCK.name)
    .library('Island', 'Island')
    .build();

const ALL_NAMES = [BEAR_A.name, BEAR_B.name, BEAR_C.name, TRINKET.name, ISLE.name];
const libraryNames = (g: ReturnType<typeof game>): string[] => {
  const byId = new Map<string, string>();
  for (const name of ALL_NAMES) {
    try {
      byId.set(g.id(name), name);
    } catch {
      // The card is not in the game.
    }
  }
  return (g.state.seats[0]?.library ?? []).map((id) => byId.get(id) ?? '?');
};

const settle = (g: ReturnType<typeof game>) => {
  g.act(0).activate(RESHAPERS.name);
  g.passAll();
};

describe('Audacious Reshapers: the text is read', () => {
  test('the ability is the cost, the reveal and the damage equal to the cards revealed', () => {
    const face = RESHAPERS.faces[0];
    const ability = face?.abilities[0];
    if (ability?.kind !== 'activated' || ability.effect.kind !== 'sequence') throw new Error('x');
    expect(ability.cost).toEqual([
      { kind: 'tap' },
      { kind: 'sacrifice', what: { types: ['artifact'] } },
    ]);
    expect(ability.effect.effects).toMatchObject([
      { kind: 'revealUntil', filter: { types: ['artifact'] }, put: 'battlefield' },
      {
        kind: 'dealDamage',
        amount: { kind: 'thisWay', what: 'cardsRevealed' },
      },
    ]);
  });

  test.each([
    [TEXT.replace('revealed this way', 'revealed')],
    [TEXT.replace('cards revealed this way', 'creature cards revealed this way')],
    [TEXT.replace('in a random order', 'in any order')],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).toBeDefined();
  });

  test('"the number of cards revealed this way" with no reveal before it is dropped', () => {
    expect(
      dropped(
        '{T}: ~ deals damage to you equal to the number of cards revealed this way.',
        'creature',
      ).stoppedAt,
    ).toBeDefined();
  });
});

describe('Audacious Reshapers: played through the engine', () => {
  test('the artifact is the third card: three cards are revealed, it enters, three damage to you, two go to the bottom (CR 701.20a, 401.4)', () => {
    const g = game([BEAR_A.name, BEAR_B.name, TRINKET.name, BEAR_C.name, ISLE.name]);
    g.expect.life(0, 40);
    settle(g);
    g.expect.zone(TRINKET.name, 'battlefield', { seat: 0 });
    g.expect.life(0, 37);
    const library = libraryNames(g);
    expect(library).toHaveLength(4);
    expect(library.slice(0, 2)).toEqual([BEAR_C.name, ISLE.name]);
    expect([...library.slice(2)].sort()).toEqual([BEAR_A.name, BEAR_B.name]);
    const reveal = g.eventsSince(0).find((e) => e.kind === 'cardsRevealed');
    expect(reveal?.kind === 'cardsRevealed' ? reveal.names : []).toEqual([
      BEAR_A.name,
      BEAR_B.name,
      TRINKET.name,
    ]);
    g.expect.invariants();
  });

  test('the first card is an artifact: one card is revealed, one damage, the library below it is untouched', () => {
    const g = game([TRINKET.name, BEAR_A.name, BEAR_B.name]);
    settle(g);
    g.expect.zone(TRINKET.name, 'battlefield', { seat: 0 });
    g.expect.life(0, 39);
    expect(libraryNames(g)).toEqual([BEAR_A.name, BEAR_B.name]);
  });

  test('no artifact in the library: every card is revealed, all go to the bottom, the damage is the library size', () => {
    const g = game([BEAR_A.name, BEAR_B.name, BEAR_C.name, ISLE.name]);
    settle(g);
    g.expect.life(0, 36);
    expect([...libraryNames(g)].sort()).toEqual(
      [BEAR_A.name, BEAR_B.name, BEAR_C.name, ISLE.name].sort(),
    );
    const reveal = g.eventsSince(0).find((e) => e.kind === 'cardsRevealed');
    expect(reveal?.kind === 'cardsRevealed' ? reveal.names : []).toHaveLength(4);
    g.expect.zone(OUTLET.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('an empty library reveals nothing and deals no damage', () => {
    const g = game([]);
    settle(g);
    g.expect.life(0, 40);
    g.expect.zone(OUTLET.name, 'graveyard', { seat: 0 });
  });

  test('the cost taps the creature and sacrifices an artifact; with no artifact to sacrifice it cannot be activated (CR 602.2)', () => {
    const g = game([TRINKET.name]);
    g.act(0).activate(RESHAPERS.name);
    g.expect.zone(OUTLET.name, 'graveyard', { seat: 0 });
    g.expect.tapped(RESHAPERS.name, true);
    const bare = scenario()
      .define(RESHAPERS)
      .seat(0)
      .battlefield(RESHAPERS.name)
      .library('Island')
      .seat(1)
      .library('Island')
      .build();
    expect(
      bare
        .legalActions(0)
        .some((a) => a.kind === 'activate' && a.object === bare.id(RESHAPERS.name)),
    ).toBe(false);
  });

  test('the creature is the source of the damage even when it is gone: last-known information (CR 608.2h)', () => {
    const g = game([BEAR_A.name, TRINKET.name]);
    g.act(0).activate(RESHAPERS.name);
    g.act(0).pass();
    g.act(1).cast(SHOCK.name, { targets: [RESHAPERS.name], pay: true });
    g.passAll();
    g.expect.zone(RESHAPERS.name, 'graveyard', { seat: 0 });
    g.expect.zone(TRINKET.name, 'battlefield', { seat: 0 });
    g.expect.life(0, 38);
  });

  test('the same seed gives the same order on the bottom, and the seed decides it (CR 401.4, determinism)', () => {
    const library = [BEAR_A.name, BEAR_B.name, BEAR_C.name, TRINKET.name, ISLE.name];
    const run = (seed: number) => {
      const g = game(library, seed);
      settle(g);
      return libraryNames(g);
    };
    expect(run(7)).toEqual(run(7));
    const orders = new Set(Array.from({ length: 12 }, (_, i) => run(i + 1).join('|')));
    expect(orders.size).toBeGreaterThan(1);
  });
});
