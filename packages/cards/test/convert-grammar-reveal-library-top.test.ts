// SYNTHETIC cards carrying the real Oracle lines of the Subjective Reality deck (issue 209): Treasure Hunt, Djinn of Wishes, Aethermage's Touch and Isolated Watchtower, read by the
// grammar and played through the engine. Pins: CR 701.20a (Reveal), 608.2c and 608.2g (instructions in order; a card played while the effect resolves), 305.1 to 305.3 (a land played
// as the land play, on one's own turn, while one is left), 401.4 (the order of cards put on the bottom), 611.2a (an ability gained for as long as the permanent stays), 602.5b (a
// restriction on activating), 205.4c (basic), 102.2 (any one opponent), and the rulings of these cards. Three seats, so "an opponent" is never the only other player.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const HUNT = parsed(
  'Synthetic Treasure Hunt',
  'Sorcery',
  'Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand.',
  { manaCost: '{1}{U}' },
);
const DJINN = parsed(
  'Synthetic Djinn of Wishes',
  'Creature — Djinn',
  "Flying\nThis creature enters with three wish counters on it.\n{2}{U}{U}, Remove a wish counter from this creature: Reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it.",
  { manaCost: '{3}{U}{U}', power: '4', toughness: '4' },
);
const TOUCH = parsed(
  "Synthetic Aethermage's Touch",
  'Instant',
  'Reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "At the beginning of your end step, return this creature to its owner\'s hand." Then put the rest of the cards revealed this way on the bottom of your library in any order.',
  { manaCost: '{2}{W}{U}' },
);
const TOWER = parsed(
  'Synthetic Isolated Watchtower',
  'Land',
  '{T}: Add {C}.\n{2}, {T}: Scry 1, then you may reveal the top card of your library. If a basic land card is revealed this way, put it onto the battlefield tapped. Activate only if an opponent controls at least two more lands than you.',
);
const NONBASIC = parsed('Synthetic Nonbasic Land', 'Land', '{T}: Add {C}.');
const BEARS = 'Grizzly Bears';

describe('Treasure Hunt: "until you reveal a nonland card, then put all cards revealed this way into your hand"', () => {
  test('the lands above the nonland card and the card go into the hand, the rest stays', () => {
    const g = scenario({ seats: 3 })
      .define(HUNT)
      .seat(0)
      .hand(HUNT.name)
      .library('Plains', 'Forest', BEARS, 'Swamp')
      .battlefield('Island', { count: 2 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(HUNT.name, { pay: true });
    g.passAll();
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone('Swamp', 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Djinn of Wishes: "You may play that card without paying its mana cost. If you don\'t, exile it."', () => {
  const setup = (library: readonly string[], active: 0 | 1 = 0) =>
    scenario({ seats: 3 })
      .define(DJINN)
      .seat(0)
      .hand('Forest')
      .library(...library)
      .battlefield(DJINN.name, { counters: { wish: 3 } })
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active })
      .build();

  test('the card enters with three wish counters, and the cost removes one', () => {
    const g = setup([BEARS, 'Plains']);
    g.expect.counters(DJINN.name, { wish: 3 });
    g.act(0).activate(DJINN.name, { pay: true });
    g.expect.counters(DJINN.name, { wish: 2 });
  });

  test('a spell revealed may be cast without paying its mana cost', () => {
    const g = setup([BEARS, 'Plains']);
    g.act(0).activate(DJINN.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell not cast is exiled', () => {
    const g = setup([BEARS, 'Plains']);
    g.act(0).activate(DJINN.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Plains', 'library', { seat: 0 });
  });

  test('a land revealed may be played as the land play of the turn (ruling, CR 305.2)', () => {
    const g = setup(['Plains', BEARS]);
    g.act(0).activate(DJINN.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'library', { seat: 0 });
    // The land play is used: the Forest in hand cannot be played now.
    expect(g.act(0).try.playLand('Forest').ok).toBe(false);
  });

  test('a land with the land play already used is not offered and is exiled (ruling)', () => {
    const g = setup(['Plains', BEARS]);
    g.act(0).playLand('Forest');
    g.act(0).activate(DJINN.name, { pay: true });
    g.passAll();
    g.expect.zone('Plains', 'exile', { seat: 0 });
  });

  test("on another player's turn a land revealed cannot be played and is exiled (ruling, CR 305.3)", () => {
    const g = setup(['Plains', BEARS], 1);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(DJINN.name, { pay: true });
    g.passAll();
    g.expect.zone('Plains', 'exile', { seat: 0 });
  });
});

describe('Aethermage\'s Touch: "You may put a creature card from among them onto the battlefield. It gains ..."', () => {
  const setup = () =>
    scenario({ seats: 3 })
      .define(TOUCH)
      .seat(0)
      .hand(TOUCH.name)
      .library(BEARS, 'Plains', 'Island', 'Forest', 'Swamp')
      .battlefield('Plains', { count: 2 })
      .battlefield('Island', { count: 2 })
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('the four cards are revealed, the creature enters, the rest go to the bottom in the order chosen', () => {
    const g = setup();
    g.act(0).cast(TOUCH.name, { pay: true });
    g.passAll();
    const revealed = g.events.filter((e) => e.kind === 'cardsRevealed');
    expect(revealed.length).toBeGreaterThan(0);
    g.act(0).chooseCards(BEARS);
    if (g.state.pending?.kind === 'arrangeCards') {
      g.act(0).arrange({ top: [], other: ['Forest', 'Island', 'Plains'] });
    }
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id({ name: 'Swamp', zone: 'library', seat: 0 }));
    expect(library).toHaveLength(4);
    g.expect.invariants();
  });

  test("the creature returns to its owner's hand at the beginning of its controller's end step", () => {
    const g = setup();
    g.act(0).cast(TOUCH.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    if (g.state.pending?.kind === 'arrangeCards') {
      g.act(0).arrange({ top: [], other: ['Forest', 'Island', 'Plains'] });
    }
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('with no creature put onto the battlefield every revealed card goes to the bottom (ruling)', () => {
    const g = setup();
    g.act(0).cast(TOUCH.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    if (g.state.pending?.kind === 'arrangeCards') {
      g.act(0).arrange({ top: [], other: [BEARS, 'Forest', 'Island', 'Plains'] });
    }
    g.expect.zone(BEARS, 'library', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id({ name: 'Swamp', zone: 'library', seat: 0 }));
  });
});

describe('Isolated Watchtower: "Activate only if an opponent controls at least two more lands than you."', () => {
  const setup = (theirs: number, top: string) =>
    scenario({ seats: 3 })
      .define(TOWER)
      .define(NONBASIC)
      .seat(0)
      .library(top, 'Forest')
      .battlefield(TOWER.name)
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .battlefield('Island', { count: theirs })
      .seat(2)
      .battlefield('Island', { count: 1 })
      .at('precombatMain', { active: 0 })
      .build();

  test('two more lands than one opponent is enough, though another has fewer (ruling); a basic land revealed enters tapped', () => {
    const g = setup(5, 'Plains');
    g.act(0).activate(TOWER.name, { pay: true });
    g.passAll();
    // Scry 1: keep the card on top.
    g.act(0).arrange({ top: ['Plains'] });
    g.act(0).accept();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.tapped('Plains');
    g.expect.invariants();
  });

  test('only one land more: the ability is not offered', () => {
    const g = setup(4, 'Plains');
    expect(g.act(0).try.activate(TOWER.name).ok).toBe(false);
  });

  test('a nonbasic land revealed stays on top', () => {
    const g = setup(5, NONBASIC.name);
    g.act(0).activate(TOWER.name, { pay: true });
    g.passAll();
    g.act(0).arrange({ top: [NONBASIC.name] });
    g.act(0).accept();
    g.expect.zone(NONBASIC.name, 'library', { seat: 0 });
  });
});

describe('near misses stay unread', () => {
  test.each([
    "Reveal the top card of your library. You may play that card without paying its mana cost. If you don't, put it on the bottom of your library.",
    'Reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains haste. Then put the rest on the bottom of your library in any order.',
    'Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your graveyard.',
  ])('%s', (line) => {
    const card = parseOnly(
      syntheticCard({
        name: 'Synthetic Other',
        typeLine: 'Sorcery',
        oracleText: line,
        manaCost: '{1}',
      }),
    );
    expect(card.support.status).not.toBe('supported');
  });
});
