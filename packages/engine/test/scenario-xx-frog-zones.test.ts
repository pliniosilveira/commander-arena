// "You may play lands and cast spells with mana value 4 or greater from the top of your library." (Glarb, Calamity's Augur) and "Whenever a permanent card is put into your
// graveyard from your library, exile it with a croak counter on it. You may play lands and cast spells from among cards you own in exile with croak counters on them." (Grolnok,
// the Omnivore), on the SYNTHETIC cards of src/cards/fixtures/synthetic-frog-zones.ts (the cards package checks that the grammar lowers the real Oracle text to the same nodes),
// in games of three and four seats.
// Pins: CR 601.3 (a permission to cast), CR 305.1 and 305.2 (a land played this way is the turn's land play), CR 202.3e and 107.3a (the mana value of a spell with {X} is read with
// the X announced, and the Scryfall ruling of 2024-07-26 on Glarb: the X must make the mana value 4 or greater), CR 110.4a (a permanent card), CR 122.1 (counters stay on a card in
// exile), CR 108.3 (the owner of a card), CR 400.7 (a card that changes zones is a new object), and the Scryfall ruling of 2021-11-19 on Grolnok (every permanent card put into the
// graveyard from the library, not only the milled ones; cards exiled by an earlier object count).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const AUGUR = 'SYNTHETIC Augur Frog';
const OMNIVORE = 'SYNTHETIC Omnivore Frog';
const RAIN = 'SYNTHETIC Frog Mill Rain'; // {U} instant: each player mills three cards
const X_SPELL = 'SYNTHETIC Spreading Growth X'; // {X}{G} sorcery: mana value 1 + X on the stack
const ANGEL = 'Serra Angel'; // {3}{W}{W} 4/4, mana value 5
const BEARS = 'Grizzly Bears'; // {1}{G} 2/2, mana value 2
const BOLT = 'Lightning Bolt'; // {R} instant
const FILLER = Array.from({ length: 10 }, () => 'Plains');
const LANDS = ['Plains', 'Plains', 'Plains', 'Forest', 'Forest', 'Mountain'];

describe('the cards are valid', () => {
  test.each([AUGUR, OMNIVORE, RAIN])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

/** Seat 0 has the Augur Frog and six lands; the top of its library is `top`. Three or four seats, seat 0's precombat main phase of turn 3. */
const augurGame = (top: readonly string[], seats: 3 | 4 = 3) => {
  const b = scenario({ seats });
  b.seat(0)
    .battlefield(AUGUR, ...LANDS)
    .library(...top, ...FILLER);
  for (let seat = 1; seat < seats; seat += 1) b.seat(seat as 1 | 2 | 3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('lands and spells with mana value 4 or greater from the top of the library (Glarb)', () => {
  test('a spell with mana value 5 on top is cast from there and resolves', () => {
    const g = augurGame([ANGEL]);
    g.expect.legal(0, { cast: { name: ANGEL, zone: 'library', seat: 0 } });
    g.act(0).cast(ANGEL, { pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
  });

  test('a spell with mana value 2 or 1 on top is not offered', () => {
    for (const top of [BEARS, BOLT]) {
      const g = augurGame([top]);
      g.expect.illegal(0, { cast: { name: top, zone: 'library', seat: 0 } });
    }
  });

  test('a land on top is played as the land play of the turn, and then no other land is (CR 305.2)', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .battlefield(AUGUR, ...LANDS)
      .hand('Island')
      .library('Forest', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.legal(0, { playLand: { name: 'Forest', zone: 'library', seat: 0 } });
    g.act(0).playLand({ name: 'Forest', zone: 'library', seat: 0 });
    g.expect.librarySize(0, FILLER.length);
    g.expect.illegal(0, { playLand: 'Island' });
  });

  test("another player's permission is not the caster's: seat 1 cannot cast its own top card", () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .battlefield(AUGUR)
      .library(...FILLER);
    b.seat(1)
      .battlefield(...LANDS)
      .library(ANGEL, ...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.expect.illegal(1, { cast: { name: ANGEL, zone: 'library', seat: 1 } });
  });

  test('a spell with {X} may be cast when an X makes its mana value 4 or greater, and only such an X is offered', () => {
    const g = augurGame([X_SPELL], 4);
    g.expect.legal(0, { cast: { name: X_SPELL, zone: 'library', seat: 0 } });
    g.act(0).cast(X_SPELL);
    g.expect.pending('chooseX', 0);
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseX') throw new Error('no X question');
    // {X}{G}: mana value 1 + X, so X is 3 at least; six lands pay X up to 5.
    expect(pending.min).toBe(3);
    expect(pending.values).toEqual([3, 4, 5]);
  });

  test('a spell with {X} that cannot be paid with a large enough X is not offered', () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .battlefield(AUGUR, 'Forest', 'Forest', 'Forest')
      .library(X_SPELL, ...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    // Three lands pay {G} and X = 2 at most: mana value 3.
    g.expect.illegal(0, { cast: { name: X_SPELL, zone: 'library', seat: 0 } });
  });

  test('the same spell from the hand is not limited: X 0 is offered', () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .battlefield(AUGUR, ...LANDS)
      .hand(X_SPELL)
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(X_SPELL);
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseX') throw new Error('no X question');
    expect(pending.min).toBe(0);
  });
});

/**
 * Seat 0 has the Omnivore Frog and the lands; `rainSeat` has the mill instant. Each library starts with Grizzly Bears, Lightning Bolt and a Forest (two permanent cards and an
 * instant), then fillers.
 */
const omnivoreGame = (seats: 3 | 4, rainSeat: 0 | 1 = 0) => {
  const b = scenario({ seats });
  for (let seat = 0; seat < seats; seat += 1) {
    const s = b.seat(seat as 0 | 1 | 2 | 3);
    if (seat === 0) s.battlefield(OMNIVORE, ...LANDS, 'Island');
    else if (seat === rainSeat) s.battlefield('Island');
    const hand = [...(seat === 0 ? [BOLT] : []), ...(seat === rainSeat ? [RAIN] : [])];
    if (hand.length > 0) s.hand(...hand);
    s.library(BEARS, BOLT, 'Forest', ...FILLER);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

/** Resolves the mill spell on the stack, then orders seat 0's two croak triggers and resolves them. */
const resolveRainAndTriggers = (g: ReturnType<typeof omnivoreGame>) => {
  g.passAll();
  g.expect.pending('orderTriggers', 0);
  g.act(0).orderTriggers(0, 1);
  g.passAll();
  g.expect.stack([]);
};

describe('permanent cards put into the graveyard from the library are exiled with croak counters (Grolnok)', () => {
  test("the controller's permanent cards are exiled with a croak counter; the instant stays; the others' cards stay in their graveyards", () => {
    const g = omnivoreGame(4);
    g.act(0).cast(RAIN, { pay: true });
    // Two triggers (the Bears and the Forest) go on the stack and resolve.
    resolveRainAndTriggers(g);
    for (const name of [BEARS, 'Forest']) {
      g.expect.zone(name, 'exile', { seat: 0 });
      expect(g.object({ name, zone: 'exile', seat: 0 }).counters.croak).toBe(1);
    }
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    for (const seat of [1, 2, 3] as const) {
      g.expect.zone(BEARS, 'graveyard', { seat });
      g.expect.zone('Forest', 'graveyard', { seat });
    }
  });

  test("another player's effect milling the controller's library triggers it too (the ruling of 2021-11-19)", () => {
    const g = omnivoreGame(3, 1);
    g.act(0).pass();
    g.act(1).cast(RAIN, { pay: true });
    resolveRainAndTriggers(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(g.object({ name: BEARS, zone: 'exile', seat: 0 }).counters.croak).toBe(1);
  });

  test('a Frog attacking mills three cards, and the permanent cards among them are exiled', () => {
    const g = omnivoreGame(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(OMNIVORE, { player: 1 });
    // The attack trigger mills three cards; then the two croak triggers.
    resolveRainAndTriggers(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
  });
});

describe('cards the controller owns in exile with croak counters may be played (Grolnok)', () => {
  const exiled = () => {
    const g = omnivoreGame(4);
    g.act(0).cast(RAIN, { pay: true });
    resolveRainAndTriggers(g);
    return g;
  };

  test('a creature card is cast from exile (a creature spell is permitted) and a land is played as the land play', () => {
    const g = exiled();
    g.expect.legal(0, { cast: { name: BEARS, zone: 'exile', seat: 0 } });
    g.expect.legal(0, { playLand: { name: 'Forest', zone: 'exile', seat: 0 } });
    g.act(0).playLand({ name: 'Forest', zone: 'exile', seat: 0 });
    g.act(0).cast({ name: BEARS, zone: 'exile', seat: 0 }, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('the permission is gone when the Frog leaves the battlefield', () => {
    const g = exiled();
    g.act(0).cast({ name: BOLT, zone: 'hand' }, { pay: true, targets: [OMNIVORE] });
    g.passAll();
    g.expect.zone(OMNIVORE, 'graveyard', { seat: 0 });
    g.expect.illegal(0, { cast: { name: BEARS, zone: 'exile', seat: 0 } });
  });

  test('another player does not get the permission for the cards they own: their own exiled card is not theirs to play', () => {
    const g = exiled();
    // Seat 1's cards stayed in its graveyard; nothing of seat 1 is in exile with a counter, and seat 1 has no permission for seat 0's cards.
    g.expect.illegal(1, { cast: { name: BEARS, zone: 'exile', seat: 0 } });
  });
});
