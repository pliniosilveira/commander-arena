// The last cards of the top 2,000, group 5: statics, prevention, replacement and token copies. Each card is the real text of the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { settle } from './convert-2000-g5-helpers';
import { parsed } from './convert-grammar-helpers';

const pt = (p: string) => ({ power: p, toughness: p });
const bird = parsed(
  'SYNTHETIC Bird',
  'Creature — Bird',
  'When this creature enters, you gain 1 life.',
  {
    ...pt('1'),
    manaCost: '{1}',
  },
);
const bear = parsed(
  'SYNTHETIC Bear',
  'Creature — Bear',
  'When this creature enters, you gain 1 life.',
  {
    ...pt('1'),
    manaCost: '{1}',
  },
);
const landfall = parsed(
  'SYNTHETIC Landfall Shrine',
  'Enchantment',
  'Whenever a land you control enters, you gain 1 life.',
);
const flock = parsed(
  'SYNTHETIC Flock Watcher',
  'Enchantment',
  'Whenever one or more creatures you control enter, you gain 1 life.',
);

const life = (g: ScenarioGame, seat = 0) => g.state.seats[seat]?.life;

// Starfield Vocalist: "If a permanent entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
// Pins: CR 603.2d (an additional time; two such effects make three), CR 603.6a.
describe('Starfield Vocalist', () => {
  const VOCALIST = real('Starfield Vocalist');
  const board = (...battlefield: string[]) =>
    scenario({ seats: 3 })
      .define(VOCALIST)
      .define(bear)
      .define(bird)
      .seat(0)
      .life(20)
      .battlefield(...battlefield, 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(bear.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test("the entering permanent's own trigger happens twice", () => {
    const g = board(VOCALIST.name);
    g.act(0).cast(bear.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(22);
    g.expect.invariants();
  });

  test('two of them make three triggers, not four', () => {
    const g = board(VOCALIST.name, VOCALIST.name);
    g.act(0).cast(bear.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(23);
  });
});

// Traveling Chocobo: "You may look at the top card of your library any time. You may play lands and cast Bird spells from the top of your library. If a land or Bird you control
// entering the battlefield causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time."
// Pins: CR 401.5, 601.3, 305.1 (the top card), CR 603.2d, 603.6a (only a land or a Bird of the controller is the cause).
describe('Traveling Chocobo', () => {
  const CHOCOBO = real('Traveling Chocobo');
  const board = (top: string, hand: readonly string[] = [], extra: readonly string[] = []) =>
    scenario({ seats: 3 })
      .define(CHOCOBO)
      .define(bear)
      .define(bird)
      .define(landfall)
      .define(flock)
      .seat(0)
      .life(20)
      .battlefield(CHOCOBO.name, ...extra, 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(...hand)
      .library(top, 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .life(20)
      .battlefield('Forest', 'Forest', 'Forest')
      .hand(bear.name, 'Forest')
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('a land on top of the library is played from there, and its landfall trigger happens twice', () => {
    const g = board('Forest', [], [landfall.name]);
    g.act(0).playLand('Forest');
    settle(g);
    expect(life(g)).toBe(22);
    g.expect.invariants();
  });

  test("a Bird is cast from the top, and its own enters trigger and another permanent's batch trigger each happen twice", () => {
    const g = board(bird.name, [], [flock.name]);
    g.act(0).cast(bird.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(24);
  });

  test('a card that is not a Bird cannot be cast from the top', () => {
    const g = board(bear.name);
    expect(() => g.act(0).cast(bear.name, { pay: true })).toThrow();
  });

  test('a creature that is not a Bird is no cause', () => {
    const g = board('Island', [bear.name], [flock.name]);
    g.act(0).cast(bear.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(22);
  });
});

// Crystal Barricade: "You have hexproof. Prevent all noncombat damage that would be dealt to other creatures you control."
// Pins: CR 615.1, 615.6 (prevented damage is never dealt), CR 510.2 (combat damage is not prevented); ruling: at the same time, the Barricade's own damage still happens.
describe('Crystal Barricade', () => {
  const BARRICADE = real('Crystal Barricade');
  const storm = parsed('SYNTHETIC Storm', 'Sorcery', '~ deals 5 damage to each creature.', {
    manaCost: '{1}',
  });
  const wall = parsed('SYNTHETIC Ogre', 'Creature — Ogre', '', { ...pt('3') });

  test('other creatures of the controller are unharmed, the Barricade and the opponents creatures are not', () => {
    const g = scenario({ seats: 3 })
      .define(BARRICADE)
      .define(storm)
      .define(wall)
      .seat(0)
      .battlefield(BARRICADE.name, wall.name, 'Mountain')
      .hand(storm.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(wall.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .battlefield(wall.name)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(storm.name, { pay: true });
    settle(g);
    const names = g.state.battlefield.map((id) => {
      const o = g.state.objects[id];
      return `${o?.controller}`;
    });
    expect(g.state.battlefield).toHaveLength(2);
    expect(names).toEqual(['0', '0']);
    g.expect.invariants();
  });

  test('combat damage to another creature is not prevented', () => {
    const g = scenario()
      .define(BARRICADE)
      .define(wall)
      .seat(0)
      .battlefield(BARRICADE.name, wall.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(wall.name)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(wall.name);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: wall.name, attacker: wall.name }]);
    g.advanceTo('postcombatMain');
    // Both 3-power creatures die to combat damage; only the Barricade is left.
    expect(g.state.battlefield).toHaveLength(1);
  });
});

// Anticausal Vestige: "When this creature leaves the battlefield, draw a card, then you may put a permanent card with mana value less than or equal to the number of lands you
// control from your hand onto the battlefield tapped." Pins: CR 603.6c (leaves the battlefield), CR 608.2d (the choice), CR 202.3, 608.2h (the lands counted as it resolves).
describe('Anticausal Vestige', () => {
  const VESTIGE = real('Anticausal Vestige');
  const bolt = parsed('SYNTHETIC Zap', 'Instant', '~ deals 9 damage to target creature.', {
    manaCost: '{1}',
  });
  const small = parsed('SYNTHETIC Small', 'Creature — Bear', '', { ...pt('1'), manaCost: '{3}' });
  const big = parsed('SYNTHETIC Big', 'Creature — Bear', '', { ...pt('1'), manaCost: '{4}' });

  test('after it leaves, a card is drawn and a permanent card up to the lands count may enter tapped', () => {
    const g = scenario({ seats: 3 })
      .define(VESTIGE)
      .define(bolt)
      .define(small)
      .define(big)
      .seat(0)
      .battlefield(VESTIGE.name, 'Mountain', 'Mountain', 'Mountain')
      .hand(bolt.name, small.name, big.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(bolt.name, { pay: true, targets: [VESTIGE.name] });
    settle(g);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    const offered = d?.kind === 'chooseCards' ? (d.legal ?? []) : [];
    // The four-drop is above the three lands; the three-drop and the drawn land are not.
    const hand = getView(g.state, 0).seats[0]?.hand ?? [];
    const names = hand.filter((o) => offered.includes(o.id)).map((o) => o.name);
    expect(names).toEqual([small.name, 'Island']);
    g.act(0).chooseCards(small.name);
    settle(g);
    const entered = getView(g.state, 0).battlefield.find((o) => o.name === small.name);
    expect(entered?.tapped).toBe(true);
    g.expect.invariants();
  });
});

// Mirror Box: the legend rule doesn't apply to your permanents; legendary creatures get +1/+1; each nontoken creature you control gets +1/+1 for each other creature you control with
// the same name. Pins: CR 704.5j (the exception), CR 201.2a, 613.4c; ruling: tokens count as the others but get no bonus, a face-down creature has no name.
describe('Mirror Box', () => {
  const BOX = real('Mirror Box');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { ...pt('1') });
  const king = parsed('SYNTHETIC King', 'Legendary Creature — Bear', '', { ...pt('1') });
  const pts = (g: ScenarioGame, name: string) =>
    getView(g.state, 0)
      .battlefield.filter((o) => o.name === name)
      .map((o) => `${o.controller}:${o.power}/${o.toughness}`)
      .sort();

  test('copies of a name count for each other, only for the controller', () => {
    const g = scenario({ seats: 3 })
      .define(BOX)
      .define(bear)
      .seat(0)
      .battlefield(BOX.name, bear.name, bear.name, bear.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(bear.name, bear.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(pts(g, bear.name)).toEqual(['0:3/3', '0:3/3', '0:3/3', '1:1/1', '1:1/1']);
    g.expect.invariants();
  });

  test('two legends of one name both stay and get +1/+1 and +1/+1 for the other', () => {
    const g = scenario()
      .define(BOX)
      .define(king)
      .seat(0)
      .battlefield(BOX.name, king.name, king.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.passAll();
    expect(pts(g, king.name)).toEqual(['0:3/3', '0:3/3']);
  });
});

// Vaultborn Tyrant: "... When this creature dies, if it's not a token, create a token that's a copy of it, except it's an artifact in addition to its other types."
// Pins: CR 603.4 (the intervening "if"), 603.10a, 707.2, 707.9b; ruling: the token's own enters ability triggers, and the token's death makes no further token.
describe('Vaultborn Tyrant', () => {
  const TYRANT = real('Vaultborn Tyrant');
  const bolt = parsed('SYNTHETIC Zap', 'Instant', '~ deals 9 damage to target creature.', {
    manaCost: '{1}',
  });
  const board = () =>
    scenario({ seats: 3 })
      .define(TYRANT)
      .define(bolt)
      .seat(0)
      .life(20)
      .battlefield(TYRANT.name, 'Mountain', 'Mountain')
      .hand(bolt.name, bolt.name)
      .library('Island', { count: 8 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('dying leaves a token copy that is also an artifact, which gains 3 and draws, and dies for good', () => {
    const g = board();
    g.act(0).cast(`${bolt.name}[0]`, { pay: true, targets: [TYRANT.name] });
    settle(g);
    const tokens = () => getView(g.state, 0).battlefield.filter((o) => o.name === TYRANT.name);
    expect(tokens()).toHaveLength(1);
    expect(tokens()[0]?.types).toEqual(expect.arrayContaining(['artifact', 'creature']));
    expect(life(g)).toBe(23);
    g.act(0).cast(bolt.name, {
      pay: true,
      targets: [{ name: TYRANT.name, zone: 'battlefield' }],
    });
    settle(g);
    expect(tokens()).toHaveLength(0);
    g.expect.invariants();
  });
});

// For the Common Good: "Create X tokens that are copies of target token you control. Then tokens you control gain indestructible until your next turn. You gain 1 life for each token
// you control." Pins: CR 107.3a, 707.2, 702.12b, 611.2c (the tokens gaining indestructible are the ones there as it resolves), CR 111.1.
describe('For the Common Good', () => {
  const GOOD = real('For the Common Good');
  const enlist = parsed(
    'SYNTHETIC Enlist',
    'Sorcery',
    'Create a 1/1 white Soldier creature token.',
    {
      manaCost: '{1}',
    },
  );
  const storm = parsed('SYNTHETIC Storm', 'Sorcery', '~ deals 5 damage to each creature.', {
    manaCost: '{1}',
  });

  test('X copies of the token, all of them indestructible, and 1 life for each token', () => {
    const g = scenario({ seats: 3 })
      .define(GOOD)
      .define(enlist)
      .define(storm)
      .seat(0)
      .life(20)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(enlist.name, GOOD.name, storm.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(enlist.name, { pay: true });
    settle(g);
    const token = getView(g.state, 0).battlefield.find((o) => o.name === 'Soldier');
    g.act(0).cast(GOOD.name, { x: 2, pay: true, targets: [token?.id ?? ''] });
    settle(g);
    const soldiers = () => getView(g.state, 0).battlefield.filter((o) => o.name === 'Soldier');
    expect(soldiers()).toHaveLength(3);
    expect(life(g)).toBe(23);
    g.act(0).cast(storm.name, { pay: true });
    settle(g);
    expect(soldiers()).toHaveLength(3);
    g.expect.invariants();
  });
});

// Jaxis, the Troublemaker: "{R}, {T}, Discard a card: Create a token that's a copy of another target creature you control. It gains haste and "When this token dies, draw a card."
// Sacrifice it at the beginning of the next end step." Pins: CR 707.2, 603.7, 613.1f; ruling: the token has haste and the dies ability, which are not copiable.
describe('Jaxis, the Troublemaker', () => {
  const JAXIS = real('Jaxis, the Troublemaker');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { ...pt('2') });
  const board = () =>
    scenario({ seats: 3 })
      .define(JAXIS)
      .define(bear)
      .seat(0)
      .battlefield(JAXIS.name, bear.name, 'Mountain')
      .hand('Island')
      .library('Swamp', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('the token copy has haste, is sacrificed at the next end step, and draws a card as it dies', () => {
    const g = board();
    g.act(0).activate(JAXIS.name, { pay: true, targets: [bear.name] });
    settle(g);
    const bears = () => getView(g.state, 0).battlefield.filter((o) => o.name === bear.name);
    expect(bears()).toHaveLength(2);
    expect(bears().filter((o) => o.keywords.includes('haste'))).toHaveLength(1);
    const hand = getView(g.state, 0).seats[0]?.hand?.length ?? 0;
    g.advanceTo('end');
    settle(g);
    expect(bears()).toHaveLength(1);
    expect(getView(g.state, 0).seats[0]?.hand).toHaveLength(hand + 1);
    g.expect.invariants();
  });
});

// Overlord of the Hauntwoods: "Whenever this permanent enters or attacks, create a tapped colorless land token named Everywhere that is every basic land type."
// Pins: CR 111.4, 205.3i, 305.6 (each basic land type gives its mana ability), 110.5b (tapped), 702.176 impending (keyword, already supported).
describe('Overlord of the Hauntwoods', () => {
  const OVERLORD = real('Overlord of the Hauntwoods');
  const white = parsed('SYNTHETIC Dawn', 'Instant', 'You gain 1 life.', { manaCost: '{W}' });
  test('cast for impending, it still makes the tapped Everywhere land, which then taps for any basic color', () => {
    const g = scenario({ seats: 3 })
      .define(OVERLORD)
      .define(white)
      .seat(0)
      .battlefield('Forest', 'Forest', 'Forest')
      .hand(OVERLORD.name, white.name)
      .library('Swamp', { count: 8 })
      .seat(1)
      .library('Forest', { count: 8 })
      .seat(2)
      .library('Swamp', { count: 8 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(OVERLORD.name, { alternative: 'impending', pay: true });
    settle(g);
    const land = () => getView(g.state, 0).battlefield.find((o) => o.name === 'Everywhere');
    expect(land()?.tapped).toBe(true);
    expect([...(land()?.subtypes ?? [])].sort()).toEqual([
      'Forest',
      'Island',
      'Mountain',
      'Plains',
      'Swamp',
    ]);
    expect(land()?.supertypes ?? []).toEqual([]);
    // On the next turn of its controller it is untapped and pays {W} by its Plains type.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).cast(white.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(41);
    g.expect.invariants();
  });
});

// Extraplanar Lens: "Imprint — When this artifact enters, you may exile target land you control. Whenever a land with the same name as the exiled card is tapped for mana, its
// controller adds one mana of any type that land produced." Pins: CR 607.2a, 201.2, 605.1b, 605.4a (a triggered mana ability, for whoever taps the land).
describe('Extraplanar Lens', () => {
  const LENS = real('Extraplanar Lens');
  const twin = parsed('SYNTHETIC Twin', 'Instant', 'You gain 1 life.', { manaCost: '{G}{G}' });
  const blue = parsed('SYNTHETIC Blue Twin', 'Instant', 'You gain 1 life.', { manaCost: '{U}{U}' });
  test('each land named like the exiled one makes a second mana, for every player who taps one', () => {
    const g = scenario({ seats: 3 })
      .define(LENS)
      .define(twin)
      .define(blue)
      .seat(0)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(LENS.name, twin.name)
      .library('Swamp', { count: 6 })
      .seat(1)
      .battlefield('Forest')
      .hand(twin.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .battlefield('Island')
      .hand(blue.name)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LENS.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: 'Forest', seat: 0, zone: 'battlefield', nth: 4 });
    g.passAll();
    g.act(0).accept();
    settle(g);
    const forests = getView(g.state, 0).battlefield.filter((o) => o.name === 'Forest');
    expect(forests).toHaveLength(5);
    // Seat 1 taps its one Forest for {G}{G}: the land has the name of the exiled card.
    g.act(0).pass();
    g.act(1).cast(twin.name, { pay: true });
    settle(g);
    expect(getView(g.state, 0).seats[1]?.life).toBe(41);
    // Seat 0: the one untapped Forest left pays {G}{G} too.
    g.act(0).cast(twin.name, { pay: true });
    settle(g);
    expect(life(g)).toBe(41);
    expect(
      getView(g.state, 0).battlefield.filter((o) => o.name === 'Forest' && !o.tapped),
    ).toHaveLength(0);
    g.expect.invariants();
    // Seat 2's Island has another name: it makes one mana only, not enough for {U}{U}.
    g.act(0).pass();
    g.act(1).pass();
    expect(() => g.act(2).cast(blue.name, { pay: true })).toThrow();
  });
});

// Brass's Tunnel-Grinder // Tecutlan, the Searing Rift: back face "{T}: Add {R}. Whenever you cast a permanent spell using mana produced by Tecutlan, discover X, where X is that
// spell's mana value." Pins: CR 601.2h, 603.2, 701.57 (discover); ruling: the discover resolves before the spell.
describe('Tecutlan, the Searing Rift', () => {
  const GRINDER = real("Brass's Tunnel-Grinder // Tecutlan, the Searing Rift");
  const relic = parsed('SYNTHETIC Relic', 'Artifact', '', { manaCost: '{R}{1}' });
  const small = parsed('SYNTHETIC Small', 'Creature — Bear', '', { manaCost: '{1}', ...pt('1') });
  const board = () =>
    scenario({ seats: 3 })
      .define(GRINDER)
      .define(relic)
      .define(small)
      .seat(0)
      .battlefield(GRINDER.name, { face: 1 })
      .battlefield('Mountain', 'Mountain')
      .hand(relic.name, relic.name)
      .library(small.name, { count: 3 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('a permanent spell paid with its mana discovers the spell’s mana value, before the spell resolves', () => {
    const g = board();
    // Tapped by hand: the relic is paid with Tecutlan's {R} and a Mountain.
    g.act(0).cast(`${relic.name}[0]`).payManual(['Tecutlan, the Searing Rift', 'Mountain[0]']);
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    // The discover resolves first: the relic is still on the stack while the player decides about the found card (mana value 1, at most 2).
    expect(g.state.pending?.kind).not.toBe('priority');
    expect(g.state.stack).toHaveLength(2);
    expect(getView(g.state, 0).exile.map((o) => o.name)).toContain(small.name);
    g.expect.invariants();
  });

  test('the automatic payment counts it too', () => {
    const g = scenario()
      .define(GRINDER)
      .define(relic)
      .seat(0)
      .battlefield(GRINDER.name, { face: 1 })
      .battlefield('Mountain')
      .hand(relic.name)
      .library('Mountain', { count: 3 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(relic.name, { pay: true });
    expect(g.state.stack).toHaveLength(2);
  });

  test('a spell paid with other mana does not', () => {
    const g = board();
    g.act(0).cast(`${relic.name}[0]`).payManual(['Mountain[0]', 'Mountain[1]']);
    expect(g.state.stack).toHaveLength(1);
  });
});
