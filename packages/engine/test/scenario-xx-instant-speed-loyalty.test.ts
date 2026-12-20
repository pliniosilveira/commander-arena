// "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant." (Jace's Machinations):
// the engine's `grantInstantSpeedLoyalty` effect. Pins: CR 606.3 (the timing of a loyalty ability, and one activation a turn for each permanent), 611.2a, 611.2c (a
// continuous effect from a resolving spell: until end of turn, its players and its group read as it applies), 514.2 (the effect ends in the cleanup step), 101.2
// (the timing permission does not lift "only once each turn"). Ruling (2026-08-21): only one loyalty ability of each permanent a turn, as usual.
// Cards (SYNTHETIC, defined in this file): an instant that grants the permission, a Jace walker and a walker of another type.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const RITE = 'SYNTHETIC Machination Rite';
const JACE = 'SYNTHETIC Jace Walker';
const DACK = 'SYNTHETIC Dack Walker Two';
const BOLT = 'Lightning Bolt';

const walker = (name: string, subtype: string) =>
  singleFaceCard({
    name,
    manaCost: ['2', 'U'],
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: [subtype],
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

const RITE_CARD = singleFaceCard({
  name: RITE,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant.",
  spell: {
    effect: {
      kind: 'grantInstantSpeedLoyalty',
      player: { kind: 'you' },
      planeswalkers: { types: ['planeswalker'], subtypes: ['Jace'], controller: 'you' },
      duration: 'untilEndOfTurn',
    },
  },
});
const JACE_CARD = walker(JACE, 'Jace');
const DACK_CARD = walker(DACK, 'Dack');

const table = (seats = 2) =>
  scenario({ seats }).define(RITE_CARD).define(JACE_CARD).define(DACK_CARD);

describe('the permission to activate loyalty abilities at instant speed (CR 606.3)', () => {
  test('the SYNTHETIC cards validate', () => {
    for (const card of [RITE_CARD, JACE_CARD, DACK_CARD]) expect(validateCard(card)).toEqual([]);
  });

  test('without it, a Jace walker is activated at sorcery timing only', () => {
    const g = table().seat(0).battlefield(JACE).at('precombatMain', { active: 1 }).build();
    expect(g.act(0).try.activate(JACE, { ability: 0 }).ok).toBe(false);
  });

  test("on an opponent's turn, a Jace walker's loyalty ability is activated, and it resolves", () => {
    const g = table()
      .seat(0)
      .battlefield(JACE, 'Island')
      .hand(RITE)
      .at('precombatMain', { active: 1 })
      .build();
    // The active player passes, so the walker's controller has priority.
    g.act(1).pass();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(1).pass();
    g.act(0).activate(JACE, { ability: 0 });
    g.expect.counters(JACE, { loyalty: 5 });
    g.passAll();
    g.expect.life(0, 42);
  });

  test('with a spell on the stack, in response to it', () => {
    const g = table().seat(0).battlefield(JACE, 'Island', 'Mountain').hand(RITE, BOLT).build();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(JACE, { ability: 0 });
    g.expect.stack([`${JACE} (ability)`, BOLT]);
  });

  test('still once a turn for each permanent (CR 606.3)', () => {
    const g = table().seat(0).battlefield(JACE, 'Island').hand(RITE).build();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(0).activate(JACE, { ability: 0 });
    const again = g.act(0).try.activate(JACE, { ability: 0 });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain('CR 606.3');
  });

  test('only the Jace planeswalkers its controller controls', () => {
    const g = table(3)
      .seat(0)
      .battlefield(JACE, DACK, 'Island', 'Mountain')
      .hand(RITE, BOLT)
      .seat(1)
      .battlefield(JACE)
      .build();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    expect(g.act(0).try.activate(DACK, { ability: 0 }).ok).toBe(false);
    g.act(0).pass();
    // The opponent's Jace is not theirs to activate at instant speed.
    expect(g.act(1).try.activate({ name: JACE, seat: 1 }, { ability: 0 }).ok).toBe(false);
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = table()
      .seat(0)
      .battlefield(JACE, 'Island')
      .hand(RITE)
      .library('Island', { count: 3 })
      .seat(1)
      .library('Island', { count: 3 })
      .build();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).pass();
    expect(g.act(0).try.activate(JACE, { ability: 0 }).ok).toBe(false);
  });
});
