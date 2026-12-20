// "Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it." and "During your turn, you may play cards you don't own with stash counters on them
// from exile, and mana of any type can be spent to cast those spells." (Tinybones, Bauble Burglar), on the SYNTHETIC card of src/cards/fixtures/synthetic-stash.ts (the cards package checks
// that the grammar lowers the real Oracle text to the same nodes), in games of three seats. Pins: CR 701.9a (discard) with CR 603.2 (the trigger is about the card in the graveyard),
// CR 400.7 (a card that left the graveyard is a new object, which the trigger no longer exiles), CR 122.1 (counters on a card in exile), CR 108.3 (owner), CR 601.2a and 305.1 (playing
// a card, the timing and land drop of its type), CR 609.4b (mana of any type), CR 611.3a (during your turn), CR 604.1 (a static ability of a permanent works while it is on the
// battlefield), and the Scryfall rulings of 2024-11-08: any card you don't own with a stash counter counts, whichever Tinybones exiled it, and every cost and timing rule applies.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateAbility, validateCard } from '../src/index';
import { exiledByYouPermitted } from '../src/rules/exiled-by';
import { scenario } from '../src/testing/index';

const BURGLAR = 'SYNTHETIC Stash Burglar';
const NIBBLE = 'SYNTHETIC Mind Nibble'; // {B} sorcery, each opponent discards a card
const BOLT = 'Lightning Bolt'; // {R}
const STUDY = 'SYNTHETIC Colorless Study'; // {1}{C} sorcery, draw a card
const MADNESS = 'SYNTHETIC Madness Bolt'; // {1}{R} instant, madness {R}
const FILLER = Array.from({ length: 12 }, () => 'Plains');

type Seat = 0 | 1 | 2;
const EXILED = (name: string, owner: Seat) => ({ name, zone: 'exile', seat: owner }) as const;

/**
 * Turn 3, seat 0 active in its precombat main phase, three seats. Seat 0 controls the Burglar (unless `burglars` says otherwise) and five Swamps; seat 1 holds `hand1` (a Mountain) and
 * seat 2 `hand2` (a Lightning Bolt); seats 1 and 2 have two Mountains each.
 */
const build = (
  options: {
    readonly burglars?: readonly Seat[];
    readonly hand0?: readonly string[];
    readonly hand1?: readonly string[];
    readonly hand2?: readonly string[];
    readonly active?: Seat;
  } = {},
) => {
  const burglars = options.burglars ?? [0];
  const b = scenario({ seats: 3 });
  for (const seat of [0, 1, 2] as const) {
    b.seat(seat);
    const hand =
      seat === 0
        ? (options.hand0 ?? [])
        : seat === 1
          ? (options.hand1 ?? ['Mountain'])
          : (options.hand2 ?? [BOLT]);
    if (hand.length > 0) b.hand(...hand);
    const lands = seat === 0 ? Array.from({ length: 5 }, () => 'Swamp') : ['Swamp', 'Swamp'];
    b.battlefield(...lands, ...(burglars.includes(seat) ? [BURGLAR] : []));
    b.library(...FILLER);
  }
  return b.at('precombatMain', { active: options.active ?? 0, turn: 3 }).build();
};

/** Pass priority until the stack is empty, ordering the triggers of one controller as they come (CR 603.3b). */
const settle = (g: ReturnType<typeof build>) => {
  for (let i = 0; i < 20; i += 1) {
    const pending = g.state.pending;
    if (pending?.kind === 'orderTriggers') {
      g.act(pending.seat).orderTriggers(...pending.triggers.map((_, n) => n));
    } else if (g.state.stack.length > 0) {
      g.passAll();
    } else return g;
  }
  return g;
};

/** Seat 0 activates the Burglar ({3}{B}, {T}): seats 1 and 2 each discard their card, and each discard triggers the Burglar. */
const stash = (g: ReturnType<typeof build>) => {
  g.act(0).activate(BURGLAR, { pay: true });
  g.passAll();
  return settle(g);
};

describe('the card is valid', () => {
  test('the SYNTHETIC card', () => {
    expect(validateCard(syntheticCard(BURGLAR))).toEqual([]);
  });

  test('the new fields of the static ability are checked', () => {
    const check = (s: Record<string, unknown>, condition?: unknown) =>
      validateAbility({
        kind: 'static',
        static: { kind: 'playFromExiledByYou', counter: 'stash', ...s },
        ...(condition === undefined ? {} : { condition }),
      } as never);
    expect(check({ notOwned: true, anySpell: true, anyManaType: true })).toEqual([]);
    expect(check({ notOwned: true }, { kind: 'yourTurn' })).toEqual([]);
    expect(check({ notOwned: false }).length).toBeGreaterThan(0);
    expect(check({ notOwned: true, owned: true }).length).toBeGreaterThan(0);
    expect(check({ anyManaType: false }).length).toBeGreaterThan(0);
    expect(check({ anyManaType: true, anyManaColor: true }).length).toBeGreaterThan(0);
  });
});

describe('the trigger: the discarded card is exiled from its graveyard with a stash counter (CR 701.9a, 122.1)', () => {
  test("each opponent's discarded card is exiled with one stash counter; its owner stays its owner", () => {
    const g = stash(build());
    for (const [name, owner] of [
      ['Mountain', 1],
      [BOLT, 2],
    ] as const) {
      const card = g.object(EXILED(name, owner));
      expect(card.owner).toBe(owner);
      expect(card.counters.stash).toBe(1);
    }
    g.expect.noObject('Mountain', { zone: 'graveyard' });
    g.expect.noObject(BOLT, { zone: 'graveyard' });
  });

  test("the controller's own discard does not trigger it: seat 1's Mind Nibble makes seats 0 and 2 discard, only seat 2's card is exiled", () => {
    const g = build({ active: 1, hand0: ['Island'], hand1: [NIBBLE] });
    g.act(1).cast(NIBBLE, { pay: true });
    settle(g);
    g.expect.zone('Island', 'graveyard', { seat: 0 });
    expect(g.object(EXILED(BOLT, 2)).counters.stash).toBe(1);
  });

  test('a card that left the graveyard before the trigger resolves is not exiled again (CR 400.7): two Burglars, one card', () => {
    // Seats 0 and 1 have a Burglar: seat 2's discard triggers both; the first exiles the card, the second finds a new object in exile and puts no second counter on it.
    const g = stash(build({ burglars: [0, 1] }));
    expect(g.object(EXILED(BOLT, 2)).counters.stash).toBe(1);
    expect(g.object(EXILED('Mountain', 1)).counters.stash).toBe(1);
  });

  test('a card discarded with madness is exiled by madness, not put into the graveyard: the trigger exiles nothing, and the card its owner then puts into the graveyard is a new object (CR 702.35a, 400.7)', () => {
    const g = build({ hand1: [MADNESS], hand2: [] });
    g.act(0).activate(BURGLAR, { pay: true });
    g.pass().pass().pass();
    // APNAP (CR 603.3b): the Burglar's trigger goes on the stack first, the madness trigger of seat 1 on top of it (the stack is listed top first).
    g.expect.stack([`${MADNESS} (ability)`, `${BURGLAR} (ability)`]);
    g.pass().pass().pass();
    // Seat 1 cannot pay {R} with its Swamps, so the card goes to its graveyard as the madness trigger resolves.
    settle(g);
    g.expect.zone(MADNESS, 'graveyard', { seat: 1 });
    expect(g.object({ name: MADNESS, zone: 'graveyard', seat: 1 }).counters.stash).toBeUndefined();
  });

  test('a card discarded with madness that is still in exile as the trigger resolves gets no stash counter (it is not in the graveyard)', () => {
    // Seat 1 is active, so its madness trigger goes on the stack first and seat 0's Burglar trigger resolves first (CR 603.3b).
    const g = build({ active: 1, hand1: [NIBBLE], hand2: [MADNESS] });
    g.act(1).cast(NIBBLE, { pay: true });
    g.pass().pass().pass();
    g.expect.stack([`${BURGLAR} (ability)`, `${MADNESS} (ability)`]);
    g.pass().pass().pass();
    expect(g.object(EXILED(MADNESS, 2)).counters.stash).toBeUndefined();
  });
});

describe("the permission: cards you don't own with stash counters, during your turn", () => {
  test("a land of another player is played from exile as the turn's land play (CR 305.1, 305.2)", () => {
    const g = stash(build());
    g.expect.legal(0, { playLand: EXILED('Mountain', 1) });
    g.act(0).playLand(EXILED('Mountain', 1));
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
  });

  test('a red spell of another player is cast with the mana of a Swamp (CR 609.4b): mana of any type', () => {
    const g = stash(build());
    // Four Swamps paid the ability; the fifth pays the Bolt.
    g.act(0).cast(EXILED(BOLT, 2), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
  });

  test('mana of any type pays a colorless symbol too: {1}{C} with two Swamps', () => {
    const g = stash(build({ hand2: [STUDY] }));
    g.act(0).playLand(EXILED('Mountain', 1));
    g.act(0).cast(EXILED(STUDY, 2), { pay: true });
    g.passAll();
    g.expect.zone(STUDY, 'graveyard', { seat: 2 });
  });

  test("not during another player's turn (CR 611.3a): in seat 1's turn seat 0 cannot cast the instant", () => {
    const g = stash(build());
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    expect(exiledByYouPermitted(g.state, 0, g.object(EXILED(BOLT, 2)), false, 0)).toBe(false);
    g.expect.illegal(0, { cast: EXILED(BOLT, 2) });
    // Its owner has no permission to cast it either.
    g.expect.illegal(2, { cast: EXILED(BOLT, 2) });
  });

  test('the timing is the card type timing: no land at the beginning of combat, the instant there (the ruling)', () => {
    const g = stash(build());
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { playLand: EXILED('Mountain', 1) });
    g.expect.legal(0, { cast: EXILED(BOLT, 2) });
  });

  test("a card the holder owns is not covered: seat 1's Burglar exiles seat 0's card, seat 0 (with a Burglar of its own) cannot play it, seat 1 can in its own turn", () => {
    const g = build({ burglars: [0, 1], active: 1, hand0: ['Island'], hand1: [NIBBLE] });
    g.act(1).cast(NIBBLE, { pay: true });
    settle(g);
    const island = g.object(EXILED('Island', 0));
    expect(island.counters.stash).toBe(1);
    g.expect.legal(1, { playLand: EXILED('Island', 0) });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.illegal(0, { playLand: EXILED('Island', 0) });
    expect(exiledByYouPermitted(g.state, 0, g.object(EXILED('Island', 0)), true)).toBe(false);
    // The card of seat 2, which seat 0 does not own, is playable: the permission itself is there.
    g.expect.legal(0, { cast: EXILED(BOLT, 2) });
  });

  test("a card another player's Burglar exiled counts (ruling 2024-11-08): seat 1's Burglar exiles seat 2's Bolt, seat 0's Burglar lets seat 0 cast it", () => {
    // Seat 0 controls a Burglar but seat 1's Burglar is the one whose trigger seat 2's discard of seat 1's turn makes.
    const g = build({ burglars: [0, 1], active: 1, hand1: [NIBBLE], hand0: [] });
    g.act(1).cast(NIBBLE, { pay: true });
    settle(g);
    expect(g.object(EXILED(BOLT, 2)).counters.stash).toBe(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.expect.legal(0, { cast: EXILED(BOLT, 2) });
  });

  test("the permission is the permanent's (CR 604.1): with the Burglar gone, nothing is playable", () => {
    const g = stash(build());
    g.expect.legal(0, { playLand: EXILED('Mountain', 1) });
    // The stolen Bolt kills the Burglar itself.
    g.act(0).cast(EXILED(BOLT, 2), { targets: [BURGLAR], pay: true });
    g.passAll();
    g.expect.zone(BURGLAR, 'graveyard', { seat: 0 });
    g.expect.illegal(0, { playLand: EXILED('Mountain', 1) });
  });
});
