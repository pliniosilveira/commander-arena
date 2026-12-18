// Glarb deck, effects group: Coiling Rebirth and Froghemoth read from their real Oracle text and run by the engine at three and four seats.
// Coiling Rebirth pins CR 702.174 (Gift: the gift is given first, the token only if it was promised), CR 400.7 ("that creature" is the new object on the battlefield, so a returned
// Phantasmal Image is copied as what it copied), CR 205.4 (a legendary creature gets no token) and CR 707.9b ("except it's 1/1" is part of the copy's values).
// Froghemoth pins CR 510.2 and 603.3d (up to as many targets as the combat damage dealt, in the graveyard of the player dealt it) and CR 608.2c (the counts of the cards exiled this way).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const REBIRTH = real('Coiling Rebirth');
const FROG = real('Froghemoth');
const IMAGE = real('Phantasmal Image');
const BEARS = 'Grizzly Bears';
const LEGEND = 'Isamaru, Hound of Konda';
const FILLER = Array.from({ length: 10 }, () => 'Island');

describe('Coiling Rebirth', () => {
  /** Seat 0 with the spell, Swamps and `graveyard`; every other seat with a library and Grizzly Bears. */
  function board(graveyard: readonly string[], seats = 3) {
    const b = scenario({ seats }).define(REBIRTH).define(IMAGE);
    for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
    b.seat(0)
      .hand(REBIRTH.name)
      .battlefield('Swamp', { count: 5 })
      .graveyard(...graveyard);
    for (let s = 1; s < seats; s += 1) b.seat(s).battlefield(BEARS);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('lowers to a return, then a 1/1 copy of the returned object if the gift was promised and it is not legendary', () => {
    expect(REBIRTH.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'moveToZone', objects: { kind: 'target' }, to: 'battlefield' },
        {
          kind: 'conditional',
          condition: {
            kind: 'and',
            terms: [
              { kind: 'giftPromised' },
              {
                kind: 'objectMatches',
                of: { kind: 'moved' },
                filter: { notSupertypes: ['legendary'] },
              },
            ],
          },
          effect: {
            kind: 'createToken',
            token: { kind: 'copyOf', object: { kind: 'moved' }, setPt: { power: 1, toughness: 1 } },
          },
        },
      ],
    });
  });

  test('with the gift promised: the opponent draws, the creature returns and a 1/1 token copy of it is created', () => {
    const g = board([BEARS]);
    const hand1 = g.state.seats[1]?.hand.length ?? 0;
    g.act(0).cast(REBIRTH.name, {
      gift: true,
      targets: [{ name: BEARS, zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    expect(g.state.seats[1]?.hand.length).toBe(hand1 + 1);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    const token = g
      .find({ name: BEARS, zone: 'battlefield', seat: 0 })
      .find((o) => o.token !== null);
    expect(token).toBeDefined();
    if (token === undefined) return;
    g.expect.pt(
      {
        name: BEARS,
        seat: 0,
        nth: g.find({ name: BEARS, zone: 'battlefield', seat: 0 }).indexOf(token),
      },
      1,
      1,
    );
    g.expect.invariants();
  });

  test('without the gift: the creature returns and no token is made, and nobody draws', () => {
    const g = board([BEARS], 4);
    const hands = [1, 2, 3].map((s) => g.state.seats[s]?.hand.length ?? 0);
    // Each of the three opponents is offered the gift in turn, and each is declined.
    g.act(0)
      .cast(REBIRTH.name)
      .gift(false)
      .gift(false)
      .gift(false)
      .targets([{ name: BEARS, zone: 'graveyard' }])
      .pay();
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect([1, 2, 3].map((s) => g.state.seats[s]?.hand.length ?? 0)).toEqual(hands);
    g.expect.invariants();
  });

  test('the gift promised to the second opponent: that player draws, and the token is still made', () => {
    const g = board([BEARS]);
    const hands = [1, 2].map((s) => g.state.seats[s]?.hand.length ?? 0);
    g.act(0)
      .cast(REBIRTH.name)
      .gift(false)
      .gift(true)
      .targets([{ name: BEARS, zone: 'graveyard' }])
      .pay();
    g.passAll();
    expect([1, 2].map((s) => g.state.seats[s]?.hand.length ?? 0)).toEqual([
      hands[0],
      (hands[1] ?? 0) + 1,
    ]);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.invariants();
  });

  test('a legendary creature returns, but gets no token even with the gift promised (CR 205.4)', () => {
    const g = board([LEGEND]);
    g.act(0).cast(REBIRTH.name, {
      gift: true,
      targets: [{ name: LEGEND, zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    expect(g.find({ name: LEGEND, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('"that creature" is the object on the battlefield: a returned Phantasmal Image is copied as what it copied (CR 400.7, 707.2)', () => {
    const g = board([IMAGE.name]);
    g.act(0).cast(REBIRTH.name, {
      gift: true,
      targets: [{ name: IMAGE.name, zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    // The Image enters as a copy of an opponent's Grizzly Bears.
    g.act(0).choosePermanents({ name: BEARS, seat: 1 });
    const mine = g.find({ name: BEARS, zone: 'battlefield', seat: 0 });
    expect(mine).toHaveLength(2);
    const token = mine.findIndex((o) => o.token !== null);
    expect(token).toBeGreaterThanOrEqual(0);
    g.expect.pt({ name: BEARS, seat: 0, nth: token }, 1, 1);
    g.expect.derived({ name: BEARS, seat: 0, nth: token }, { subtypes: ['Bear', 'Illusion'] });
    // No question to copy anything else: the token is not a fresh Phantasmal Image.
    expect(g.state.pending?.kind === 'choosePermanent').toBe(false);
    g.expect.invariants();
  });
});

describe('Froghemoth', () => {
  /** Seat 0 attacks with the Froghemoth; seat 1 (the one attacked) has `graveyard`; seat 2 has a graveyard of its own. */
  function board(graveyard: readonly string[], seats = 3) {
    const b = scenario({ seats }).define(FROG);
    for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(FROG.name);
    b.seat(1).graveyard(...graveyard);
    for (let s = 2; s < seats; s += 1) b.seat(s).graveyard(BEARS, 'Lightning Bolt');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test("lowers to up to as many targets as the damage, in the damaged player's graveyard", () => {
    expect(FROG.faces[0]?.abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      targets: [
        {
          what: { kind: 'object', filter: { zone: 'graveyard', controller: 'triggerPlayer' } },
          upToTriggerAmount: true,
        },
      ],
    });
  });

  test('4 damage: up to four cards of that player; +1/+1 for each creature card, 1 life for each other card', () => {
    const g = board([BEARS, 'Llanowar Elves', 'Lightning Bolt', 'Island', 'Serra Angel']);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(FROG.name, { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('targets', 0);
    const d = g.state.pending;
    if (d?.kind === 'targets') {
      // Only seat 1's cards can be chosen, at most four of them.
      expect(JSON.stringify(d)).toContain('"max":4');
    }
    g.act(0).chooseTargets(
      { name: BEARS, seat: 1, zone: 'graveyard' },
      { name: 'Llanowar Elves', seat: 1, zone: 'graveyard' },
      { name: 'Lightning Bolt', seat: 1, zone: 'graveyard' },
      { name: 'Island', seat: 1, zone: 'graveyard' },
    );
    g.passAll();
    for (const name of [BEARS, 'Llanowar Elves', 'Lightning Bolt', 'Island']) {
      g.expect.zone(name, 'exile', { seat: 1 });
    }
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
    g.expect.counters(FROG.name, { '+1/+1': 2 });
    g.expect.life(0, 42);
    g.expect.life(1, 36);
    // Seat 2's graveyard is untouched.
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test("another player's graveyard cannot be targeted (four seats)", () => {
    const g = board([BEARS], 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(FROG.name, { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('targets', 0);
    expect(() => g.act(0).chooseTargets({ name: BEARS, seat: 2, zone: 'graveyard' })).toThrow();
    g.act(0).chooseTargets({ name: BEARS, seat: 1, zone: 'graveyard' });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.counters(FROG.name, { '+1/+1': 1 });
    g.expect.life(0, 40);
    g.expect.invariants();
  });
});
