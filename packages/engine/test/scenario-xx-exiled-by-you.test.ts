// "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those
// spells." (Haldan, Avid Arcanist), on the SYNTHETIC cards of src/cards/fixtures/synthetic-haldan.ts (the cards package checks that the grammar lowers the real Oracle text to the same
// node), in games of three seats. Pins: CR 406.1 and 608.2 (the player who exiled a card is the controller of the effect, never the card's owner by assumption), CR 601.2a and 305.1
// (playing a card), CR 604.1 and 113.6 (a static ability of a permanent works while it is on the battlefield), CR 609.4b (mana as though of any color), CR 400.7 (a card that leaves exile
// is a new object), CR 715.3 (a creature card with an Adventure may be cast as the Adventure), and the Scryfall rulings of 2020-04-17: the permission applies only while the permanent is on the
// battlefield, cards exiled before it entered count, and it changes no timing.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateAbility, validateCard } from '../src/index';
import { exiledByYouPermitted } from '../src/rules/exiled-by';
import { scenario } from '../src/testing/index';

const SCRIBE = 'SYNTHETIC Arcanist Scribe';
const VOID_SCRIBE = 'SYNTHETIC Void Scribe';
const EXILER = 'SYNTHETIC Fetch Exiler';
const PLAIN = 'SYNTHETIC Plain Exiler';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt'; // {R}
const OWL = 'SYNTHETIC Wise Owl // Peek'; // Wise Owl {2}{U} 1/1 flier; Peek {U} sorcery, draw a card
const FILLER = Array.from({ length: 12 }, () => 'Plains');

type Seat = 0 | 1 | 2;
const FROM = (name: string, seat: Seat) => ({ name, zone: 'exile', seat }) as const;

/**
 * Turn 3, seat 0 in its precombat main phase. The top of the libraries: seat 0 a Grizzly Bears, seat 1 a Mountain, seat 2 a Lightning Bolt (or `third`). Seat 0 has Mountain, Island and
 * Forest; seat 1 a Mountain and a Lightning Bolt in hand; seat 2 a Forest and a Mountain. `scribeSeat` has the permission on the battlefield; `exilerSeat` has the exiling instant in hand.
 */
const build = (options: {
  readonly scribeSeat?: Seat;
  readonly scribe?: string;
  readonly exilerSeat: Seat;
  readonly exiler?: string;
  readonly third?: string;
  readonly scribeInHand?: boolean;
  readonly handLand?: boolean;
}) => {
  const scribe = options.scribe ?? SCRIBE;
  const exiler = options.exiler ?? EXILER;
  const b = scenario({ seats: 3 });
  for (const seat of [0, 1, 2] as const) {
    b.seat(seat);
    const lands =
      seat === 0
        ? ['Mountain', 'Island', 'Forest']
        : seat === 1
          ? ['Mountain', 'Mountain']
          : ['Forest', 'Mountain'];
    const hand: string[] = [];
    if (options.exilerSeat === seat) hand.push(exiler);
    if (seat === 1) hand.push(BOLT);
    if (options.handLand === true && seat === 0) hand.push('Plains');
    if (options.scribeInHand === true && options.scribeSeat === seat) hand.push(scribe);
    if (hand.length > 0) b.hand(...hand);
    const onBoard = [
      ...lands,
      ...(options.scribeSeat === seat && options.scribeInHand !== true ? [scribe] : []),
    ];
    b.battlefield(...onBoard);
    const top = seat === 0 ? BEARS : seat === 1 ? 'Mountain' : (options.third ?? BOLT);
    b.library(top, ...FILLER);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the cards are valid', () => {
  test('the SYNTHETIC cards', () => {
    for (const name of [SCRIBE, VOID_SCRIBE, EXILER, PLAIN]) {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    }
  });

  test('the fields of the static ability are checked', () => {
    const check = (s: Record<string, unknown>) =>
      validateAbility({ kind: 'static', static: { kind: 'playFromExiledByYou', ...s } } as never);
    expect(check({ counter: 'fetch' })).toEqual([]);
    expect(check({ counter: 'fetch', anyManaColor: true })).toEqual([]);
    expect(check({ counter: '' }).length).toBeGreaterThan(0);
    expect(check({}).length).toBeGreaterThan(0);
    expect(check({ counter: 'fetch', anyManaColor: false }).length).toBeGreaterThan(0);
  });
});

describe('a card an effect exiles remembers the player who exiled it (CR 406.1, 608.2)', () => {
  test("it is the controller of the effect: seat 1's spell exiles the cards of seats 0, 1 and 2, all exiled by seat 1", () => {
    const g = build({ exilerSeat: 1 });
    g.act(0).pass();
    g.act(1).cast(EXILER, { pay: true });
    g.passAll();
    for (const [name, owner] of [
      [BEARS, 0],
      ['Mountain', 1],
      [BOLT, 2],
    ] as const) {
      const card = g.object(FROM(name, owner));
      expect(card.owner).toBe(owner);
      expect(card.exiledBy).toBe(1);
      expect(card.counters.fetch).toBe(1);
    }
  });

  test("seat 2's own spell: its own card and the others' cards are exiled by seat 2, not by their owners", () => {
    const g = build({ exilerSeat: 2 });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(EXILER, { pay: true });
    g.passAll();
    for (const [name, owner] of [
      [BEARS, 0],
      ['Mountain', 1],
      [BOLT, 2],
    ] as const) {
      expect(g.object(FROM(name, owner)).exiledBy).toBe(2);
    }
  });

  test('a card that has left exile is a new object and is exiled by no one (CR 400.7)', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0 });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.act(0).playLand(FROM('Mountain', 1));
    const mountains = g.find({ name: 'Mountain', zone: 'battlefield', seat: 0 });
    expect(mountains).toHaveLength(2);
    expect(mountains.every((m) => m.exiledBy === undefined)).toBe(true);
  });
});

describe('the permission: lands and noncreature spells among the cards you exiled with fetch counters', () => {
  const exiledByHolder = () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0 });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    return g;
  };

  test("a land of another player is played from exile as the turn's land play (CR 305.1, 305.2)", () => {
    const g = exiledByHolder();
    g.expect.legal(0, { playLand: FROM('Mountain', 1) });
    g.act(0).playLand(FROM('Mountain', 1));
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
  });

  test("a noncreature spell of another player is cast with mana of any color: a red spell with a Forest (CR 609.4b), then it is the caster's spell", () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0 });
    // Only the Forest is left untapped for the second spell: the Mountain pays the exiling instant.
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
    g.act(0).cast(FROM(BOLT, 2), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
  });

  test('a creature card is not castable: "noncreature spells" (the card of seat 0 is a Grizzly Bears)', () => {
    const g = exiledByHolder();
    g.expect.illegal(0, { cast: FROM(BEARS, 0) });
  });

  test('a creature card with an Adventure may be cast as the Adventure, not as the creature (ruling 2020-04-17, CR 715.3)', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0, third: OWL });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: FROM(OWL, 2), face: 0 });
    g.expect.legal(0, { cast: FROM(OWL, 2), face: 1 });
    g.act(0).cast(FROM(OWL, 2), { face: 1, pay: true });
    g.passAll();
    // Peek drew a card for seat 0 and the card is exiled on an Adventure.
    expect(g.object(FROM(OWL, 2)).onAdventure).toBe(true);
  });

  test('the timing is the card type timing: a land is not played at the beginning of combat, an instant is cast there (the ruling)', () => {
    const g = exiledByHolder();
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { playLand: FROM('Mountain', 1) });
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
  });

  test('the land drop of the turn still applies: after a land from the hand, no land from exile (CR 305.2)', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0, handLand: true });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.legal(0, { playLand: FROM('Mountain', 1) });
    g.act(0).playLand('Plains');
    g.expect.illegal(0, { playLand: FROM('Mountain', 1) });
  });
});

describe('cards you exiled: not the cards another player exiled, and not the cards you own (3 seats)', () => {
  test("seat 0 has the permanent but seat 1 exiled the cards (in seat 0's turn): none is playable by seat 0, and by no other seat either", () => {
    const g = build({ exilerSeat: 1, scribeSeat: 0 });
    g.act(0).pass();
    g.act(1).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.step('precombatMain', { active: 0 });
    g.expect.illegal(0, { playLand: FROM('Mountain', 1) });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    for (const seat of [0, 1, 2] as const) {
      for (const [name, owner] of [
        [BEARS, 0],
        ['Mountain', 1],
        [BOLT, 2],
      ] as const) {
        expect(exiledByYouPermitted(g.state, seat, g.object(FROM(name, owner)), true)).toBe(false);
      }
    }
  });

  test('seat 1 has the permanent and owns the Mountain, but seat 0 exiled it: seat 1 cannot play its own card, in its own turn either', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 1 });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    expect(g.object(FROM('Mountain', 1)).exiledBy).toBe(0);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    g.expect.illegal(1, { playLand: FROM('Mountain', 1) });
    g.expect.illegal(1, { cast: FROM(BOLT, 2) });
  });

  test('seat 1 has the permanent and exiles the cards with its own spell: it plays the cards of seats 0 and 2 in its turn, seat 0 and seat 2 cannot', () => {
    const g = build({ exilerSeat: 1, scribeSeat: 1 });
    g.act(0).pass();
    g.act(1).cast(EXILER, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    g.expect.legal(1, { playLand: FROM('Mountain', 1) });
    g.expect.legal(1, { cast: FROM(BOLT, 2) });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.expect.illegal(2, { cast: FROM(BOLT, 2) });
    expect(exiledByYouPermitted(g.state, 0, g.object(FROM(BOLT, 2)), false, 0)).toBe(false);
    expect(exiledByYouPermitted(g.state, 2, g.object(FROM(BOLT, 2)), false, 0)).toBe(false);
    expect(exiledByYouPermitted(g.state, 1, g.object(FROM(BOLT, 2)), false, 0)).toBe(true);
  });

  test('a card exiled with no counter is not covered, and neither is a card with a counter of another kind', () => {
    const plain = build({ exilerSeat: 0, scribeSeat: 0, exiler: PLAIN });
    plain.act(0).cast(PLAIN, { pay: true });
    plain.passAll();
    expect(plain.object(FROM(BOLT, 2)).exiledBy).toBe(0);
    plain.expect.illegal(0, { cast: FROM(BOLT, 2) });
    plain.expect.illegal(0, { playLand: FROM('Mountain', 1) });
    const other = build({ exilerSeat: 0, scribeSeat: 0, scribe: VOID_SCRIBE });
    other.act(0).cast(EXILER, { pay: true });
    other.passAll();
    other.expect.illegal(0, { cast: FROM(BOLT, 2) });
    other.expect.illegal(0, { playLand: FROM('Mountain', 1) });
  });
});

describe("the permission is the permanent's (ruling 2020-04-17, CR 604.1, 113.6)", () => {
  test('the cards exiled before the permanent entered count: it is cast after the exile', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0, scribeInHand: true });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.act(0).cast(SCRIBE, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
    g.expect.legal(0, { playLand: FROM('Mountain', 1) });
  });

  test('when the permanent leaves the battlefield the cards stay exiled and cannot be played', () => {
    const g = build({ exilerSeat: 0, scribeSeat: 0 });
    g.act(0).cast(EXILER, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: FROM(BOLT, 2) });
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [SCRIBE], pay: true });
    g.passAll();
    g.expect.zone(SCRIBE, 'graveyard', { seat: 0 });
    g.expect.zone(BOLT, 'exile', { seat: 2 });
    g.expect.illegal(0, { cast: FROM(BOLT, 2) });
    g.expect.illegal(0, { playLand: FROM('Mountain', 1) });
  });
});
