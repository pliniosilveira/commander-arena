// "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant." as a static ability: the emblem of Teferi,
// Temporal Archmage (the engine's `instantSpeedLoyalty` static). Pins: CR 114.4 (an emblem's static ability works from the command zone), 606.3 (the timing of a
// loyalty ability, and one activation a turn for each permanent), 101.2 (the timing permission does not lift "only once each turn"). Rulings (2014-11-07): the
// once-a-turn rule still applies, so a planeswalker may be activated once on its controller's turn and once on each opponent's turn.
// Cards (SYNTHETIC, defined in this file): a walker whose [-1] gives the emblem, a plain walker, and a permanent with the same static ability.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ARCHMAGE = 'SYNTHETIC Emblem Archmage';
const WALKER = 'SYNTHETIC Plain Walker';
const BEACON = 'SYNTHETIC Loyalty Beacon';
const BOLT = 'Lightning Bolt';

const STATIC: Ability = {
  kind: 'static',
  static: {
    kind: 'instantSpeedLoyalty',
    planeswalkers: { types: ['planeswalker'], controller: 'you' },
  },
};
const TEXT =
  "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant.";

const ARCHMAGE_CARD = singleFaceCard({
  name: ARCHMAGE,
  manaCost: ['4', 'U', 'U'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Teferi'],
  colors: ['U'],
  colorIdentity: ['U'],
  loyalty: 5,
  oracleText: `+1: You gain 2 life.\n−1: You get an emblem with "${TEXT}"`,
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: -1 }],
      effect: { kind: 'createEmblem', abilities: [STATIC], text: TEXT },
    },
  ],
});

const WALKER_CARD = singleFaceCard({
  name: WALKER,
  manaCost: ['2', 'U'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Jace'],
  colors: ['U'],
  colorIdentity: ['U'],
  loyalty: 4,
  oracleText: '+1: You gain 2 life.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
    },
  ],
});

const BEACON_CARD = singleFaceCard({
  name: BEACON,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: TEXT,
  abilities: [STATIC],
});

const table = (seats = 2) =>
  scenario({ seats }).define(ARCHMAGE_CARD).define(WALKER_CARD).define(BEACON_CARD);

/** Seat 0 activates the [-1] in its main phase and lets it resolve: seat 0 has the emblem. */
function withEmblem(g: ReturnType<ReturnType<typeof table>['build']>): void {
  g.act(0).activate(ARCHMAGE, { ability: 1 });
  g.passAll();
}

describe('the static permission to activate loyalty abilities at instant speed (CR 606.3, 114.4)', () => {
  test('the SYNTHETIC cards validate', () => {
    for (const card of [ARCHMAGE_CARD, WALKER_CARD, BEACON_CARD]) {
      expect(validateCard(card)).toEqual([]);
    }
  });

  test("before the emblem, a walker is not activated on an opponent's turn", () => {
    const g = table().seat(0).battlefield(WALKER).at('precombatMain', { active: 1 }).build();
    g.act(1).pass();
    expect(g.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(false);
  });

  test("with the emblem, a walker is activated on an opponent's turn, with a spell on the stack, and resolves", () => {
    const g = table(3)
      .seat(0)
      .battlefield(ARCHMAGE, WALKER)
      .library('Island', { count: 5 })
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library('Island', { count: 5 })
      .seat(2)
      .library('Island', { count: 5 })
      .build();
    withEmblem(g);
    g.expect.counters(ARCHMAGE, { loyalty: 4 });
    g.advanceTo('precombatMain', { turn: 'next' });
    // Seat 1's turn: it casts a spell, and seat 0 responds with a loyalty ability.
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.stack([`${WALKER} (ability)`, BOLT]);
    g.passAll();
    g.expect.life(0, 42);
  });

  test('still once a turn for each planeswalker, on each turn (CR 606.3)', () => {
    const g = table(3)
      .seat(0)
      .battlefield(ARCHMAGE, WALKER)
      .library('Island', { count: 5 })
      .seat(1)
      .library('Island', { count: 5 })
      .seat(2)
      .library('Island', { count: 5 })
      .build();
    withEmblem(g);
    // The Archmage has been activated this turn already.
    expect(g.act(0).try.activate(ARCHMAGE, { ability: 0 }).ok).toBe(false);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    const again = g.act(0).try.activate(WALKER, { ability: 0 });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain('CR 606.3');
    // The next turn (an opponent's): each walker once more, then no more.
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.act(1).pass();
    g.act(2).pass();
    expect(g.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(false);
    g.act(0).activate(ARCHMAGE, { ability: 0 });
    g.passAll();
    g.expect.life(0, 46);
    g.expect.counters(WALKER, { loyalty: 6 });
    // The third seat's turn: once more.
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(2).pass();
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 7 });
  });

  test("an opponent's planeswalkers are not theirs to activate at instant speed", () => {
    const g = table()
      .seat(0)
      .battlefield(ARCHMAGE, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .battlefield(WALKER)
      .build();
    withEmblem(g);
    // Seat 1 has priority on seat 0's turn, with a spell on the stack: the emblem is not theirs.
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    expect(g.act(1).try.activate({ name: WALKER, seat: 1 }, { ability: 0 }).ok).toBe(false);
  });

  test('a permanent with the static ability gives the permission while it is on the battlefield', () => {
    const g = table()
      .seat(0)
      .battlefield(BEACON, WALKER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.counters(WALKER, { loyalty: 5 });
  });
});
