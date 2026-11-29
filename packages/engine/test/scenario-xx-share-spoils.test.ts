// "During each player's turn, that player may play a land or cast a spell from among cards exiled with this enchantment" (Share the Spoils), on the SYNTHETIC card of
// src/cards/fixtures/synthetic-share-spoils.ts (the cards package checks that the grammar lowers the real Oracle text to these same nodes), in games of three seats.
// Pins: CR 607.2a (cards exiled with a permanent), CR 601.2a and 305.1 (playing a card), CR 305.2 (one land a turn), CR 609.4b (mana as though of any color), CR 603.2 (triggers),
// CR 104.3 and 800.4a (a player who loses the game leaves it), CR 400.7 (a card that leaves exile is a new object), and the Scryfall rulings of 2021-07-23: a player plays one land or
// casts one spell in a turn of theirs (not one of each), the normal timing and land-drop rules apply, and the cards cannot be played once the enchantment has left the battlefield.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateAbility, validateCard } from '../src/index';
import { linkedExilePlayPermitted } from '../src/rules/linked-exile-play';
import { scenario } from '../src/testing/index';

const KEEPER = 'SYNTHETIC Spoils Keeper';
const BREAKER = 'SYNTHETIC Spoils Breaker';
const BEARS = 'Grizzly Bears'; // {1}{G}
const SPIDER = 'Giant Spider';
const ANGEL = 'Serra Angel';
const BOLT = 'Lightning Bolt'; // {R}
const COUNTER = 'Counterspell';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

/**
 * Seat 0 casts the enchantment in its own turn. The top of the libraries: seat 0 Grizzly Bears then Giant Spider, seat 1 a Mountain then Serra Angel, seat 2 Lightning Bolt then
 * Counterspell. Seat 2 has only Forests, to show that the mana of the spells it casts is any color.
 */
const cast = () => {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand(KEEPER)
    .battlefield('Mountain', 'Mountain', 'Forest', 'Forest', 'Forest')
    .library(BEARS, SPIDER, ...FILLER)
    .seat(1)
    .hand(BREAKER)
    .battlefield('Mountain', 'Mountain', 'Mountain')
    .library('Mountain', ANGEL, ...FILLER)
    .seat(2)
    .battlefield('Forest', 'Forest', 'Forest')
    .library(BOLT, COUNTER, ...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(KEEPER, { pay: true });
  g.passAll();
  return g;
};

const FROM = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'exile', seat }) as const;

describe('the card is valid', () => {
  test('SYNTHETIC Spoils Keeper and Spoils Breaker', () => {
    expect(validateCard(syntheticCard(KEEPER))).toEqual([]);
    expect(validateCard(syntheticCard(BREAKER))).toEqual([]);
  });

  test('the new fields are checked', () => {
    const turnPlayer = (v: unknown) =>
      validateAbility({
        kind: 'static',
        static: { kind: 'playFromLinkedExile', turnPlayer: v },
      } as never);
    expect(turnPlayer({})).toEqual([]);
    expect(turnPlayer({ anyManaColor: false }).length).toBeGreaterThan(0);
    expect(
      validateAbility({
        kind: 'triggered',
        trigger: { kind: 'playsCard', who: 'everyone' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      } as never).length,
    ).toBeGreaterThan(0);
    expect(
      validateAbility({
        kind: 'triggered',
        trigger: { kind: 'losesGame', who: 'nobody' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      } as never).length,
    ).toBeGreaterThan(0);
  });
});

describe('the enchantment exiles the top card of each player library as it enters (CR 607.2a, 701.13, 101.4)', () => {
  test('three cards, one of each library, are exiled with it', () => {
    const g = cast();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Mountain', 'exile', { seat: 1 });
    g.expect.zone(BOLT, 'exile', { seat: 2 });
    g.expect.librarySize(0, FILLER.length + 1);
    g.expect.librarySize(1, FILLER.length + 1);
    g.expect.librarySize(2, FILLER.length + 1);
    expect(g.object(KEEPER).linkedExile).toHaveLength(3);
  });
});

describe("in a player's own turn that player plays one card from among the exiled cards", () => {
  test("the controller's own turn: a spell cast from exile with mana of any color, whoever owns the card", () => {
    const g = cast();
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
    g.act(0).cast(FROM(BOLT, 2), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
  });

  test("a land from exile is a land play of the turn (CR 305.2), and it takes the player's use of the turn", () => {
    const g = cast();
    g.expect.legal(0, { playLand: FROM('Mountain', 1) });
    g.act(0).playLand(FROM('Mountain', 1));
    g.expect.zone('Mountain', 'battlefield', { seat: 1 });
    // The permission was used: no other card, a spell or a land, from the exiled ones this turn (the ruling: one land or one spell, not one of each).
    g.expect.illegal(0, { cast: FROM(BEARS, 0) });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
  });

  test('a spell cast takes the use of the turn: no second spell and no land from the exiled cards', () => {
    const g = cast();
    g.act(0).cast(FROM(BEARS, 0), { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.expect.illegal(0, { playLand: FROM('Mountain', 1) });
  });

  test('when they do, the player exiles the top card of their own library, and only theirs', () => {
    const g = cast();
    g.act(0).cast(FROM(BEARS, 0), { pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    g.expect.librarySize(0, FILLER.length);
    // The libraries of the others are untouched.
    g.expect.librarySize(1, FILLER.length + 1);
    g.expect.librarySize(2, FILLER.length + 1);
    // The card is exiled with the enchantment, so it may be played in a later turn.
    expect(g.object(KEEPER).linkedExile).toContain(g.id(FROM(SPIDER, 0)));
  });

  test('playing a land triggers it too: the land of another seat exiles the top card of the one who played it', () => {
    const g = cast();
    g.act(0).playLand(FROM('Mountain', 1));
    g.passAll();
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    g.expect.librarySize(1, FILLER.length + 1);
  });

  test('a card that is not exiled with the enchantment is not offered (CR 607.2a)', () => {
    const g = cast();
    const top = g.object({ name: SPIDER, zone: 'library', seat: 0 });
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell' && a.object === top.id)).toBe(
      false,
    );
  });

  test('the normal timing still applies: a creature cannot be cast from exile at the beginning of combat, an instant can', () => {
    const g = cast();
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { cast: FROM(BEARS, 0) });
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
  });
});

describe('the other players use it in their own turns, and not in a turn of another player (3 seats)', () => {
  test('seat 1 plays the exiled Mountain in its turn, and seat 0 and seat 2 cannot play anything in it', () => {
    const g = cast();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    g.expect.legal(1, { playLand: FROM('Mountain', 1) });
    g.expect.illegal(0, { cast: FROM(BEARS, 0) });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.expect.illegal(2, { cast: FROM(BOLT, 2) });
    g.expect.illegal(2, { cast: FROM(BEARS, 0) });
    g.act(1).playLand(FROM('Mountain', 1));
    g.passAll();
    // Its own library: it drew Serra Angel in its draw step (the Mountain was exiled), so the next top card is a Plains.
    g.expect.librarySize(1, FILLER.length - 1);
    expect(g.find({ name: 'Plains', zone: 'exile', seat: 1 })).toHaveLength(1);
    // Seat 0 and seat 2 libraries are not touched.
    g.expect.zone(SPIDER, 'library', { seat: 0 });
  });

  test('seat 2 casts a red spell with Forests only (mana as though of any color) and the one who casts it exiles from its library', () => {
    const g = cast();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.expect.illegal(1, { cast: FROM(BOLT, 2) });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.act(2).cast(FROM(BOLT, 2), { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    // Seat 2 drew the Counterspell in its draw step; the card exiled is the top card of its library now, a Plains.
    expect(g.find({ name: 'Plains', zone: 'exile', seat: 2 })).toHaveLength(1);
    // The libraries of the others are untouched by it (seat 1 drew once, in its own turn).
    g.expect.librarySize(0, FILLER.length + 1);
    g.expect.librarySize(1, FILLER.length);
    // One spell in the turn: nothing more.
    g.expect.illegal(2, { cast: FROM(BEARS, 0) });
  });

  test('a card of another player cast by seat 2 is cast by seat 2 (it is the controller of the spell)', () => {
    const g = cast();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(2).cast(FROM(BEARS, 0), { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    expect(g.object(BEARS).controller).toBe(2);
  });

  test('there is no limit in the sense of cards but one in the sense of turns: each seat plays once each of its own turns, and the use comes back', () => {
    const g = cast();
    g.act(0).playLand(FROM('Mountain', 1));
    g.passAll();
    g.expect.illegal(0, { cast: FROM(BEARS, 0) });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast(FROM(BEARS, 0), { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    // Seat 0 again (turn 6): the permission is its to use again.
    g.expect.step('precombatMain', { active: 0 });
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
  });
});

describe('the permission ends with the enchantment and the loss of the game (CR 400.7, 800.4a)', () => {
  test('once the enchantment has left the battlefield the exiled cards cannot be played; they stay exiled (the ruling)', () => {
    const g = cast();
    // Seat 1 destroys it at the end of seat 0's turn, then it is seat 1's turn.
    g.act(0).pass();
    g.act(1).cast(BREAKER, { targets: [KEEPER], pay: true });
    g.passAll();
    g.expect.zone(KEEPER, 'graveyard', { seat: 0 });
    g.expect.zone(BOLT, 'exile', { seat: 2 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.illegal(1, { playLand: FROM('Mountain', 1) });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.illegal(2, { cast: FROM(BOLT, 2) });
  });

  test("a player who has lost the game is nobody's holder, even in what would be their turn", () => {
    const g = cast();
    const mountain = g.object(FROM('Mountain', 1));
    const asSeat1 = { ...g.state, turn: { ...g.state.turn, activeSeat: 1 as const } };
    expect(linkedExilePlayPermitted(asSeat1, 1, mountain)).toBe(true);
    const lost = {
      ...asSeat1,
      seats: asSeat1.seats.map((s) => (s.id === 1 ? { ...s, hasLost: true } : s)),
    };
    expect(linkedExilePlayPermitted(lost as typeof asSeat1, 1, mountain)).toBe(false);
  });

  test('whenever an opponent loses the game, the top card of each remaining library is exiled with it', () => {
    const g = cast();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).concede();
    g.expect.hasLost(2);
    g.passAll();
    // Seat 0 and seat 1 each exile their top card; the cards of seat 2 left the game with it.
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.noObject(BOLT);
    g.expect.noObject(COUNTER);
    expect(g.object(KEEPER).linkedExile).toContain(g.id(FROM(SPIDER, 0)));
    g.expect.invariants();
  });

  test('it does not trigger for the loss of its own controller', () => {
    const g = cast();
    g.act(0).concede();
    g.expect.hasLost(0);
    g.expect.noObject(KEEPER);
    g.expect.zone(ANGEL, 'library', { seat: 1 });
  });
});
