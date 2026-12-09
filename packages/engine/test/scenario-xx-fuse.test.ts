// Fuse (CR 702.102; the rules text was not available in this repository, so the subrules are not cited): a split card with Fuse may be cast from its owner's hand as both halves at once,
// one spell with the combined characteristics of the card (CR 709.4b, 709.4c: both names, the combined mana cost, so the mana value is the sum), the targets of both halves, and the
// left half's instructions then the right half's. Each half alone is cast as any split half is (CR 709.3). A target illegal as the spell resolves makes only what names it do nothing;
// the spell is removed only when all its targets are illegal (CR 608.2b). Cards are SYNTHETIC (src/cards/fixtures/synthetic-fuse.ts).
import { describe, expect, test } from 'vitest';
import { SYNTHETIC_FUSE_LIST } from '../src/cards/fixtures/synthetic-fuse';
import { type Action, getLegalActions, manaValue, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { viewOf } from './layout-helpers';

const LEAP = 'SYNTHETIC Leap // Kick'; // Leap {1}{U}: flying counter and base 5/5 on t1 you control; Kick {1}{R}: t1 you control bites t2 an opponent controls
const NUDGE = 'SYNTHETIC Nudge // Shove'; // Nudge {U} sorcery: draw a card; Shove {1}{B} sorcery: each opponent loses 2 life
const SINGE = 'SYNTHETIC Singe // Mend'; // Singe {R}: 2 damage to target creature (a split card without Fuse)
const FUSED = 2; // the face of both halves: one past the last half

const casts = (g: ScenarioGame, seat: 0 | 1 = 0): Action[] =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'castSpell');

const LIB = Array.from({ length: 6 }, () => 'Island');

const leapGame = () =>
  scenario()
    .seat(0)
    .library(...LIB)
    .hand(LEAP)
    .battlefield('Island', 'Island', 'Mountain', 'Mountain')
    .battlefield('Grizzly Bears', { label: 'mine' })
    .battlefield('Grizzly Bears', { label: 'other' })
    .seat(1)
    .library(...LIB)
    .hand(SINGE)
    .battlefield('Mountain')
    .battlefield('Giant Spider', { label: 'theirs' })
    .at('precombatMain', { active: 0 })
    .build();

describe('the definitions', () => {
  test('are valid', () => {
    for (const def of SYNTHETIC_FUSE_LIST) expect(validateCard(def), def.name).toEqual([]);
  });
});

describe('casting both halves from the hand (CR 702.102)', () => {
  test('the fused cast is one more option beside each half', () => {
    const g = leapGame();
    const id = g.id(LEAP);
    expect(casts(g)).toEqual([
      { kind: 'castSpell', object: id, face: 0 },
      { kind: 'castSpell', object: id, face: 1 },
      { kind: 'castSpell', object: id, face: FUSED },
    ]);
  });

  test('both costs are paid, the spell has both names and the combined mana value, and both halves resolve in order', () => {
    const g = leapGame();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['mine', 'other', 'theirs'], pay: true });
    // {1}{U} and {1}{R}: all four lands.
    const lands = [...g.find({ name: 'Island' }), ...g.find({ name: 'Mountain' })].filter(
      (o) => o.owner === 0,
    );
    expect(lands.filter((o) => o.tapped)).toHaveLength(4);
    const v = viewOf(g, LEAP);
    expect(v.zone).toBe('stack');
    expect(v.name).toBe('Leap // Kick');
    expect(v.manaCost).toEqual(['1', 'U', '1', 'R']);
    // The mana value of the fused spell is the sum of the halves' (CR 709.4b, 202.3).
    expect(manaValue(v.manaCost ?? [])).toBe(4);
    expect(v.colors).toEqual(['U', 'R']);
    const cast = g.events.find((e) => e.kind === 'spellCast');
    expect(cast).toMatchObject({ kind: 'spellCast', face: FUSED, fused: true });
    g.passAll();
    // Leap first: "mine" is a 5/5 with a flying counter; then Kick: "other" (2 power) deals 2 damage to the Giant Spider (2/4).
    const mine = g.object('mine');
    expect(mine.counters.flying).toBe(1);
    expect(g.view(0).battlefield.find((o) => o.id === mine.id)?.power).toBe(5);
    expect(g.object('theirs').damage).toBe(2);
    g.expect.zone(LEAP, 'graveyard', { seat: 0 });
    expect(viewOf(g, LEAP).name).toBe('Leap // Kick');
    expect(g.state.objects[g.id(LEAP)]?.face).toBe(0);
    g.expect.invariants();
  });

  test('the left half runs first: the creature both halves name bites with the power the left half gave it', () => {
    const g = leapGame();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['mine', 'mine', 'theirs'], pay: true });
    g.passAll();
    // A 5/5 deals 5 damage: the Giant Spider dies.
    expect(g.find({ name: 'Giant Spider', zone: 'graveyard' })).toHaveLength(1);
  });

  test('a half with no legal target: only the other half alone is offered, never both', () => {
    const g = scenario()
      .seat(0)
      .hand(LEAP)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    // No creature an opponent controls: Kick cannot be cast, and so neither can both halves (CR 601.2c: every target is chosen).
    expect(casts(g)).toEqual([{ kind: 'castSpell', object: g.id(LEAP), face: 0 }]);
    g.expect.illegal(0, { cast: LEAP, face: FUSED });
  });

  test('both halves need the mana of both', () => {
    const g = scenario()
      .seat(0)
      .hand(LEAP)
      .battlefield('Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.legal(0, { cast: LEAP, face: 0 });
    g.expect.legal(0, { cast: LEAP, face: 1 });
    g.expect.illegal(0, { cast: LEAP, face: FUSED });
  });

  test('a half alone is still cast as before', () => {
    const g = leapGame();
    g.act(0).cast(LEAP, { face: 0, targets: ['mine'], pay: true });
    const v = viewOf(g, LEAP);
    expect(v.name).toBe('Leap');
    expect(v.manaCost).toEqual(['1', 'U']);
    g.passAll();
    expect(g.object('mine').counters.flying).toBe(1);
    expect(g.object('theirs').damage).toBe(0);
  });

  test("the timing is that of the halves: sorceries are not cast on another player's turn (CR 307.1, 709.4c)", () => {
    const g = scenario()
      .seat(0)
      .library(...LIB)
      .hand(NUDGE)
      .battlefield('Island', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 1 })
      .build();
    // Seat 1's turn: once seat 1 passes, seat 0 has priority and may cast neither half nor both.
    g.act(1).pass();
    expect(casts(g)).toEqual([]);
  });

  test('a spell with no target: both halves resolve', () => {
    const g = scenario()
      .seat(0)
      .library(...LIB)
      .hand(NUDGE)
      .battlefield('Island', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(NUDGE, { face: FUSED, pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(before); // one card cast, one drawn
    g.expect.life(1, 38);
  });
});

describe('a copy of a fused spell (CR 707.10)', () => {
  test('copies both halves', () => {
    const g = scenario()
      .seat(0)
      .library(...LIB)
      .hand(NUDGE, 'SYNTHETIC Exact Twin')
      .battlefield('Island', 'Island', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NUDGE, { face: FUSED, pay: true });
    g.act(0).cast('SYNTHETIC Exact Twin', { targets: [{ name: NUDGE, zone: 'stack' }], pay: true });
    g.passAll();
    g.passAll();
    g.passAll();
    // The copy and the spell: two cards drawn, and each opponent lost 2 life twice.
    g.expect.life(1, 36);
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });
});

describe('only from the hand', () => {
  test('a card with Fuse in the command zone (a zone it may be cast from) is cast as one half only', () => {
    const g = scenario()
      .seat(0)
      .commander(LEAP)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.legal(0, { cast: LEAP, face: 0 });
    g.expect.legal(0, { cast: LEAP, face: 1 });
    g.expect.illegal(0, { cast: LEAP, face: FUSED });
  });

  for (const zone of ['graveyard', 'exile'] as const) {
    test(`not offered from the ${zone}, even when the card may be cast from there`, () => {
      const g = scenario()
        .seat(0)
        [zone](LEAP)
        .battlefield('Island', 'Island', 'Mountain', 'Mountain')
        .battlefield('Grizzly Bears', { label: 'mine' })
        .seat(1)
        .battlefield('Giant Spider')
        .at('precombatMain', { active: 0 })
        .build();
      g.expect.illegal(0, { cast: LEAP, face: FUSED });
      expect(casts(g).filter((a) => a.kind === 'castSpell' && a.face === FUSED)).toEqual([]);
    });
  }
});

describe('targets that become illegal (CR 608.2b)', () => {
  test("the right half's target is gone: the left half still resolves", () => {
    const g = leapGame();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['other', 'mine', 'theirs'], pay: true });
    g.act(0).pass();
    // Seat 1 kills "mine" (the right half's creature) in response.
    g.act(1).cast(SINGE, { face: 0, targets: ['mine'], pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'graveyard' })).toHaveLength(1);
    // Leap resolved on "other"; Kick did nothing.
    expect(g.object('other').counters.flying).toBe(1);
    expect(g.object('theirs').damage).toBe(0);
    expect(g.events.some((e) => e.kind === 'fizzled')).toBe(false);
    g.expect.zone(LEAP, 'graveyard', { seat: 0 });
  });

  test("the left half's target is gone: the right half still resolves", () => {
    const g = leapGame();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['mine', 'other', 'theirs'], pay: true });
    g.act(0).pass();
    g.act(1).cast(SINGE, { face: 0, targets: ['mine'], pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'graveyard' })).toHaveLength(1);
    // Kick: "other" (2 power) deals 2 damage to the Giant Spider.
    expect(g.object('theirs').damage).toBe(2);
  });

  test('the creature both halves name is gone: the spell resolves and does nothing', () => {
    const g = scenario()
      .seat(0)
      .hand(LEAP)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .hand(SINGE)
      .battlefield('Mountain')
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['mine', 'mine', 'theirs'], pay: true });
    g.act(0).pass();
    g.act(1).cast(SINGE, { face: 0, targets: ['mine'], pay: true });
    g.passAll();
    // "theirs" is still a legal target, so the fused spell resolves; "mine" is gone, so it deals no damage.
    expect(g.events.some((e) => e.kind === 'fizzled')).toBe(false);
    expect(g.object('theirs').damage).toBe(0);
    g.expect.zone(LEAP, 'graveyard', { seat: 0 });
  });
});

describe('more than one opponent', () => {
  test("the right half's target is chosen among the creatures of every opponent", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(LEAP)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .battlefield('Giant Spider', { label: 'giant' })
      .seat(2)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LEAP, { face: FUSED, targets: ['mine', 'mine', 'bears'], pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'graveyard' })).toHaveLength(1);
    expect(g.object('giant').damage).toBe(0);
    g.expect.invariants();
  });
});
