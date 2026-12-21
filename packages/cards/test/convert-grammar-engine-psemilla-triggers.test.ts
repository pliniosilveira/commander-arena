// Psemilla deck (issue 1165), triggers group: Heliod's Emissary, Invisible Woman, Sue Storm, Remote Farm, Evershrike's Gift and Kinbinding, imported from their real text and played.
// - "Whenever this creature or enchanted creature attacks, ..." (CR 702.103b, 303.4d: a bestow card; an Aura never enchants itself, so the two subjects are two permanents).
// - "Whenever you put one or more +1/+1 counters on one or more other Heroes you control, ..." (CR 603.2c: once for the counters one run of events puts on any number of them).
// - "{T}, Remove a depletion counter from this land: Add {W}{W}. If there are no depletion counters on this land, sacrifice it." (CR 605.1a, 605.3b, 118.3, 701.21a).
// - "{1}{W}, Blight 2: Return this card from your graveyard to your hand. Activate only as a sorcery." (CR 113.6b, 701.68a, 602.5d).
// - "Creatures you control get +X/+X, where X is the number of creatures that entered the battlefield under your control this turn." (CR 400.7, 110.2, 613.4c, 611.3a).
// Other cards are SYNTHETIC (parsed here) or engine fixtures.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const EMISSARY = real("Heliod's Emissary");
const SUE = real('Invisible Woman, Sue Storm');
const FARM = real('Remote Farm');
const GIFT = real("Evershrike's Gift");
const KINBINDING = real('Kinbinding');

const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('the cards import as supported', () => {
  test.each([EMISSARY, SUE, FARM, GIFT, KINBINDING])('$name', (card) => {
    expect(card.faces[0]?.abilities.length).toBeGreaterThan(0);
  });
});

describe("Heliod's Emissary: whenever this creature or enchanted creature attacks, tap target creature an opponent controls", () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(EMISSARY)
      .seat(0)
      .library(...LIBRARY)
      .hand(EMISSARY.name)
      .battlefield('Plains', { count: 7 })
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Llanowar Elves', { label: 'elves' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('as a creature, its attack taps a creature an opponent controls', () => {
    const g = scenario({ seats: 3 })
      .define(EMISSARY)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(EMISSARY.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(EMISSARY.name, { player: 2 });
    // The one legal target (the creature of seat 1) is chosen by the engine.
    g.passAll();
    g.expect.tapped('theirs');
    g.expect.invariants();
  });

  test('bestowed, the attack of the enchanted creature taps a creature of any opponent, and the host gets +3/+3', () => {
    const g = build();
    g.act(0).cast(EMISSARY.name, { alternative: 'bestow', targets: ['mine'], pay: true });
    g.passAll();
    g.expect.attached(EMISSARY.name, 'mine');
    g.expect.pt('mine', 5, 5);
    g.advanceTo('declareAttackers');
    g.act(0).attack('mine', { player: 1 });
    // Seat 2 is an opponent too: its creature is a legal target, the attacked player's is not required.
    g.act(0).chooseTargets('elves');
    g.passAll();
    g.expect.tapped('elves');
    g.expect.tapped('theirs', false);
    g.expect.invariants();
  });

  test('a creature you control is not a legal target', () => {
    const g = build();
    g.act(0).cast(EMISSARY.name, { alternative: 'bestow', targets: ['mine'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack('mine', { player: 1 });
    expect(() => g.act(0).chooseTargets('mine')).toThrow();
  });
});

describe('Invisible Woman, Sue Storm: once for the counters put on one or more other Heroes you control', () => {
  const HERO = parsed('SYNTHETIC Plain Hero', 'Creature — Human Hero', '', {
    manaCost: '{1}{W}',
    power: '2',
    toughness: '2',
  });
  const RALLY = parsed(
    'SYNTHETIC Rally',
    'Sorcery',
    'Put a +1/+1 counter on each creature you control.',
    { manaCost: '{W}' },
  );
  const build = () =>
    scenario({ seats: 3 })
      .define(SUE)
      .define(HERO)
      .define(RALLY)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SUE.name, 'Plains')
      .battlefield(HERO.name, HERO.name)
      .hand(RALLY.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(HERO.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('counters on two other Heroes at once make one 0/4 Wall with defender', () => {
    const g = build();
    g.act(0).cast(RALLY.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const walls = g.find({ name: 'Wall', zone: 'battlefield', seat: 0 });
    expect(walls).toHaveLength(1);
    g.expect.pt({ name: 'Wall', zone: 'battlefield', seat: 0 }, 0, 4);
    g.expect.derived({ name: 'Wall', zone: 'battlefield', seat: 0 }, { subtypes: ['Wall'] });
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('"you may": declined, no Wall', () => {
    const g = build();
    g.act(0).cast(RALLY.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(g.find({ name: 'Wall', zone: 'battlefield' })).toHaveLength(0);
  });
});

describe('Remote Farm: a depletion land', () => {
  const build = (counters: number) =>
    scenario()
      .define(FARM)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(FARM.name, { counters: { depletion: counters } })
      .hand(FARM.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it enters tapped with two depletion counters', () => {
    const g = build(1);
    g.act(0).playLand({ name: FARM.name, zone: 'hand' });
    const played = { name: FARM.name, zone: 'battlefield' as const, nth: 1 };
    g.expect.tapped(played);
    g.expect.counters(played, { depletion: 2 });
  });

  test('with two counters it adds {W}{W} and stays; the last counter sacrifices it', () => {
    const g = build(2);
    const onBattlefield = { name: FARM.name, zone: 'battlefield' as const };
    g.act(0).tapForMana(onBattlefield);
    g.expect.pool(0, { W: 2 });
    g.expect.counters(onBattlefield, { depletion: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).tapForMana({ name: FARM.name, zone: 'battlefield' });
    g.expect.pool(0, { W: 2 });
    expect(g.find({ name: FARM.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });
});

describe("Evershrike's Gift: {1}{W}, Blight 2: return this card from your graveyard to your hand, as a sorcery", () => {
  const build = (mine: readonly string[]) =>
    scenario()
      .define(GIFT)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(GIFT.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(...mine)
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const fromGraveyard = { name: GIFT.name, zone: 'graveyard' as const, seat: 0 as const };

  test('paid with two -1/-1 counters on a creature you control, the card returns to your hand', () => {
    const g = build(['Giant Spider']);
    g.act(0).activate(fromGraveyard, { pay: true });
    g.expect.counters('Giant Spider', { '-1/-1': 2 });
    g.passAll();
    g.expect.zone(GIFT.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a 2/2 blighted by 2 dies, and the ability still resolves', () => {
    const g = build([BEARS]);
    g.act(0).activate(fromGraveyard, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(GIFT.name, 'hand', { seat: 0 });
  });

  test('with no creature to blight, it cannot be activated', () => {
    const g = build([]);
    expect(g.act(0).try.activate(fromGraveyard).ok).toBe(false);
  });

  test('only as a sorcery: not on an opponent turn', () => {
    const g = build(['Giant Spider']);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.act(0).try.activate(fromGraveyard).ok).toBe(false);
  });

  test('the Aura: enchanted creature gets +1/+0 and has flying', () => {
    const g = scenario()
      .define(GIFT)
      .seat(0)
      .library(...LIBRARY)
      .hand(GIFT.name)
      .battlefield('Plains', BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GIFT.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 3, 2);
    g.expect.derived(BEARS, { keywords: ['flying'] });
  });
});

describe('Kinbinding: +X/+X for each creature that entered under your control this turn', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(KINBINDING)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KINBINDING.name, 'Forest', 'Forest')
      .battlefield(BEARS, { label: 'old' })
      .hand(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature cast this turn raises all your creatures, and the Kithkin made at the beginning of combat raises them again', () => {
    const g = build();
    g.expect.pt('old', 2, 2);
    g.act(0).cast({ name: BEARS, zone: 'hand' }, { pay: true });
    g.passAll();
    g.expect.pt('old', 3, 3);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.pt('old', 4, 4);
    g.expect.pt({ name: 'Kithkin', zone: 'battlefield', seat: 0 }, 3, 3);
    g.expect.invariants();
  });
});
