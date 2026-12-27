// The last cards of the top 2,500, group 6: mana, transform and miscellaneous. Each card is the real text of the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

// Urza's Workshop: "Metalcraft — {T}: Add {C} for each Urza's land you control. Activate only if you control three or more artifacts."
// Pins: CR 205.3i (the Urza's land type), CR 602.5b (the restriction).
describe("Urza's Workshop", () => {
  const WORKSHOP = real("Urza's Workshop");
  const mine = real("Urza's Mine");
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  test("counts the Urza's lands of its controller, only with three artifacts", () => {
    const build = (artifacts: number) =>
      scenario()
        .define(WORKSHOP)
        .define(mine)
        .define(trinket)
        .seat(0)
        .library('Swamp', { count: 4 })
        .battlefield(WORKSHOP.name, mine.name, mine.name, 'Swamp')
        .battlefield(...Array.from({ length: artifacts }, () => trinket.name))
        .seat(1)
        .battlefield(mine.name)
        .library('Swamp', { count: 4 })
        .at('precombatMain', { active: 0 })
        .build();
    const short = build(2);
    short.act(0).try.tapForMana(WORKSHOP.name, { ability: 1 });
    short.expect.tapped(WORKSHOP.name, false);
    const g = build(3);
    g.act(0).tapForMana(WORKSHOP.name, { ability: 1 });
    g.expect.pool(0, { C: 3 });
    g.expect.invariants();
  });
});

// The Cabbage Merchant: "Tap two untapped Foods you control: Add one mana of any color."
// Pins: CR 118.3, 605.3b (two permanents as the cost of a mana ability), CR 701.21a (the Food of the second ability is not the Food's own).
describe('The Cabbage Merchant', () => {
  const CABBAGE = real('The Cabbage Merchant');
  const roll = parsed('SYNTHETIC Food Card', 'Artifact — Food', '');
  const golem = parsed('SYNTHETIC Food Golem', 'Artifact Creature — Food Golem', '', {
    power: '2',
    toughness: '2',
  });
  const build = () =>
    scenario({ seats: 3 })
      .define(CABBAGE)
      .define(roll)
      .define(golem)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield(CABBAGE.name, roll.name, roll.name, roll.name, golem.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  const options = (g: ReturnType<typeof build>) =>
    g.legalActions(0).filter((a) => a.kind === 'activateAbility');

  test('the player is offered each different pair once, and taps the two they name', () => {
    const g = build();
    const merchant = options(g).filter((a) => a.tappedMany !== undefined && a.color === 'G');
    // Two Food cards, or one Food card with the Food creature.
    expect(merchant.map((a) => a.tappedMany?.length)).toEqual([2, 2]);
    const chosen = merchant[1];
    if (chosen === undefined) throw new Error('no option');
    g.act(0).choose(chosen);
    g.expect.pool(0, { G: 1 });
    const view = getView(g.state, 0).battlefield;
    expect(
      view
        .filter((o) => o.tapped)
        .map((o) => o.id)
        .sort(),
    ).toEqual([...(chosen.tappedMany ?? [])].sort());
    g.expect.tapped(CABBAGE.name, false);
    g.expect.invariants();
  });

  test('the payment planner taps two Foods for a spell', () => {
    const bear = parsed('SYNTHETIC Green Bear', 'Creature — Bear', '', {
      manaCost: '{G}',
      power: '2',
      toughness: '2',
    });
    const g = scenario()
      .define(CABBAGE)
      .define(roll)
      .define(bear)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield(CABBAGE.name, roll.name, roll.name)
      .hand(bear.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    expect(
      getView(g.state, 0).battlefield.filter((o) => o.name === roll.name && o.tapped),
    ).toHaveLength(2);
    g.expect.zone(bear.name, 'battlefield');
    g.expect.invariants();
  });

  test('one untapped Food is not enough', () => {
    const g = scenario()
      .define(CABBAGE)
      .define(roll)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield(CABBAGE.name, roll.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(options(g)).toEqual([]);
  });
});

// PuPu UFO: "{3}: Until end of turn, this creature's base power becomes equal to the number of Towns you control."
// Pins: CR 613.4b (layer 7b; counters still apply in 7c), the number read as the ability resolves and then fixed, the toughness left alone.
describe('PuPu UFO', () => {
  const UFO = real('PuPu UFO');
  const town = parsed('SYNTHETIC Town', 'Land — Town', '');
  test('base power is the number of Towns as it resolves; toughness and counters stay', () => {
    const g = scenario()
      .define(UFO)
      .define(town)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield(town.name, town.name, town.name, 'Swamp', 'Swamp', 'Swamp')
      .battlefield(UFO.name, { counters: { '+1/+1': 1 } })
      .hand(town.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield(town.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(UFO.name, 1, 5);
    g.act(0).activate(UFO.name, { ability: 2 }).pay();
    g.passAll();
    g.expect.pt(UFO.name, 4, 5);
    g.act(0).playLand(town.name);
    g.expect.pt(UFO.name, 4, 5);
    g.expect.invariants();
  });
});

// Tinder Wall: "{R}, Sacrifice this creature: It deals 2 damage to target creature it's blocking."
// Pins: CR 509.1g (the creature the source blocks), CR 608.2b, 608.2h (the Wall is gone as it resolves: what it blocked is its last known information).
describe('Tinder Wall', () => {
  const WALL = real('Tinder Wall');
  const bear = parsed('SYNTHETIC Big Bear', 'Creature — Bear', '', { power: '3', toughness: '3' });
  const other = parsed('SYNTHETIC Other Bear', 'Creature — Bear', '', {
    power: '2',
    toughness: '2',
  });
  test('sacrificed to damage the attacker it blocks, and only that one', () => {
    const g = scenario()
      .define(WALL)
      .define(bear)
      .define(other)
      .seat(0)
      .library('Forest', { count: 4 })
      .battlefield(bear.name, other.name)
      .seat(1)
      .library('Mountain', { count: 4 })
      .battlefield(WALL.name, 'Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([bear.name, other.name]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: bear.name }]);
    g.act(0).pass();
    g.act(1).tapForMana('Mountain');
    g.act(1).activate(WALL.name, { ability: 2 }).targets([bear.name]).pay();
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard');
    g.expect.damage(bear.name, 2);
    g.expect.damage(other.name, 0);
    g.expect.invariants();
  });
});

// Ruthless Technomancer: "{2}{B}, Sacrifice X artifacts: Return target creature card with power X or less from your graveyard to the battlefield. X can't be 0."
// Pins: CR 107.3a (X is announced; at least 1), CR 601.2c (the target's power is at most X), CR 701.21a (the artifacts are sacrificed as the cost).
describe('Ruthless Technomancer', () => {
  const MANCER = real('Ruthless Technomancer');
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  const two = parsed('SYNTHETIC Two Power', 'Creature — Bear', '', { power: '2', toughness: '2' });
  const six = parsed('SYNTHETIC Six Power', 'Creature — Bear', '', { power: '6', toughness: '6' });
  const zero = parsed('SYNTHETIC No Power', 'Creature — Wall', '', { power: '0', toughness: '4' });
  const build = (artifacts: number) =>
    scenario()
      .define(MANCER)
      .define(trinket)
      .define(two)
      .define(six)
      .define(zero)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield(MANCER.name, 'Swamp', 'Swamp', 'Swamp')
      .battlefield(...Array.from({ length: artifacts }, () => trinket.name))
      .graveyard(two.name, six.name, zero.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
  const offered = (g: ReturnType<typeof build>) =>
    g.legalActions(0).some((a) => a.kind === 'activate');

  test('X is the artifacts sacrificed, and the card returned has power X or less', () => {
    const g = build(3);
    const ask = g.act(0).activate(MANCER.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('no X question');
    expect(d.min).toBe(1);
    ask.x(2).targets([two.name]).pay();
    const trinkets = g.find({ name: trinket.name });
    const [first, second] = trinkets;
    if (first === undefined || second === undefined) throw new Error('no artifacts');
    g.act(0).choosePermanents(first.id, second.id);
    g.passAll();
    g.expect.zone(two.name, 'battlefield');
    g.expect.invariants();
    expect(getView(g.state, 0).battlefield.filter((o) => o.name === trinket.name)).toHaveLength(1);
  });

  test('no artifact, no activation: X cannot be 0 even with a card of power 0', () => {
    expect(offered(build(0))).toBe(false);
    expect(offered(build(1))).toBe(true);
  });
});

// Thousand Moons Smithy: "At the beginning of your first main phase, you may tap five untapped artifacts and/or creatures you control. If you do, transform ~."
// Pins: CR 608.2d (the permanents are chosen as the ability resolves), CR 608.2c ("if you do" needs all five), CR 712.8 (the back face).
describe('Thousand Moons Smithy // Barracks of the Thousand', () => {
  const SMITHY = real('Thousand Moons Smithy // Barracks of the Thousand');
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
  const build = (artifacts: number, creatures: number) =>
    scenario()
      .define(SMITHY)
      .define(trinket)
      .define(bear)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(SMITHY.name)
      .battlefield(...Array.from({ length: artifacts }, () => trinket.name))
      .battlefield(...Array.from({ length: creatures }, () => bear.name))
      .seat(1)
      .library('Forest', { count: 4 })
      .at('upkeep', { active: 0 })
      .build();
  const front = SMITHY.faces[0]?.name ?? '';

  test('tapping five artifacts and creatures, the Smithy among them, transforms it', () => {
    const g = build(2, 2);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const view = getView(g.state, 0).battlefield;
    expect(view.filter((o) => o.tapped)).toHaveLength(5);
    expect(view.map((o) => o.name)).toContain('Barracks of the Thousand');
    expect(view.map((o) => o.name)).not.toContain(front);
    g.expect.invariants();
  });

  test('with only four there is nothing to pay and it does not transform', () => {
    const g = build(2, 1);
    g.advanceTo('precombatMain');
    g.passAll();
    if (g.state.pending?.kind !== 'priority') g.act(0).accept();
    g.passAll();
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).toContain(front);
    expect(getView(g.state, 0).battlefield.filter((o) => o.tapped)).toHaveLength(0);
  });
});

// Akiri, Fearless Voyager: "{W}: You may unattach an Equipment from a creature you control. If you do, tap that creature and it gains indestructible until end of turn."
// Pins: CR 608.2d (the Equipment is chosen on resolution, or none), CR 701.3d (it stays on the battlefield), CR 608.2c ("if you do").
describe('Akiri, Fearless Voyager', () => {
  const AKIRI = real('Akiri, Fearless Voyager');
  const sword = parsed(
    'SYNTHETIC Sword',
    'Artifact — Equipment',
    'Equipped creature gets +1/+0.\nEquip {1}',
    {
      manaCost: '{1}',
    },
  );
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
  const build = () => {
    const g = scenario()
      .define(AKIRI)
      .define(sword)
      .define(bear)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(AKIRI.name, bear.name, sword.name, 'Plains', 'Plains')
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(sword.name).targets([bear.name]).pay();
    g.passAll();
    return g;
  };
  const view = (g: ReturnType<typeof build>, name: string) =>
    getView(g.state, 0).battlefield.find((o) => o.name === name);

  test('unattaching taps that creature and it is indestructible', () => {
    const g = build();
    g.act(0).activate(AKIRI.name).pay();
    g.passAll();
    g.act(0).choosePermanents(sword.name);
    g.passAll();
    expect(view(g, sword.name)?.attachedTo).toBeFalsy();
    expect(view(g, bear.name)?.tapped).toBe(true);
    expect(view(g, bear.name)?.keywords).toContain('indestructible');
    g.expect.invariants();
  });

  test('choosing nothing leaves everything as it was', () => {
    const g = build();
    g.act(0).activate(AKIRI.name).pay();
    g.passAll();
    g.act(0).choosePermanents();
    g.passAll();
    expect(view(g, sword.name)?.attachedTo).toBeTruthy();
    expect(view(g, bear.name)?.tapped).toBe(false);
    expect(view(g, bear.name)?.keywords).not.toContain('indestructible');
  });
});

// Overpowering Attack: "Untap all creatures you control that attacked this turn. If it's your main phase, there is an additional combat phase after this phase, followed by an additional main phase."
// Pins: CR 508.1 (who attacked), CR 500.8 (the added phases), CR 505.1a (the added main phase).
describe('Overpowering Attack', () => {
  const ATTACK = real('Overpowering Attack');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
  const idle = parsed('SYNTHETIC Idle', 'Creature — Bear', '', { power: '1', toughness: '1' });

  test('after combat it untaps the attackers and adds a combat phase and a main phase', () => {
    const g = scenario()
      .define(ATTACK)
      .define(bear)
      .define(idle)
      .seat(0)
      .library('Mountain', { count: 4 })
      .hand(ATTACK.name)
      .battlefield(bear.name, idle.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([bear.name]);
    g.advanceTo('postcombatMain');
    const state = (name: string) => getView(g.state, 0).battlefield.find((o) => o.name === name);
    expect(state(bear.name)?.tapped).toBe(true);
    g.act(0).cast(ATTACK.name).pay();
    g.passAll();
    expect(state(bear.name)?.tapped).toBe(false);
    g.advanceTo('declareAttackers');
    g.act(0).attack([bear.name]);
    g.advanceTo('postcombatMain');
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.invariants();
  });
});

// Primal Amulet // Primal Wellspring: "Instant and sorcery spells you cast cost {1} less to cast. Whenever you cast an instant or sorcery spell, put a charge counter on this artifact. Then if
// there are four or more charge counters on it, you may remove those counters and transform it."
// Pins: CR 122.1, 701.27a (the counters come off and the permanent transforms together, or neither), CR 608.2d (the offer).
describe('Primal Amulet // Primal Wellspring', () => {
  const AMULET = real('Primal Amulet // Primal Wellspring');
  const front = AMULET.faces[0]?.name ?? '';
  const zap = parsed('SYNTHETIC Zap', 'Instant', 'You gain 1 life.', { manaCost: '{1}' });
  const build = () =>
    scenario()
      .define(AMULET)
      .define(zap)
      .seat(0)
      .library('Plains', { count: 4 })
      .hand(...Array.from({ length: 5 }, () => zap.name))
      .battlefield(AMULET.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
  const castOne = (g: ReturnType<typeof build>) => {
    g.act(0).cast({ name: zap.name, nth: 0 });
    g.passAll();
  };

  test('the fourth spell offers to remove the counters and transform it', () => {
    const g = build();
    for (let i = 0; i < 3; i += 1) castOne(g);
    expect(getView(g.state, 0).battlefield[0]?.counters).toEqual({ charge: 3 });
    castOne(g);
    g.act(0).accept();
    g.passAll();
    const after = getView(g.state, 0).battlefield[0];
    expect(after?.name).toBe('Primal Wellspring');
    expect(after?.counters ?? {}).toEqual({});
    g.expect.invariants();
  });

  test('declining keeps the counters and offers again with the next spell', () => {
    const g = build();
    for (let i = 0; i < 4; i += 1) castOne(g);
    g.act(0).decline();
    g.passAll();
    expect(getView(g.state, 0).battlefield[0]?.name).toBe(front);
    expect(getView(g.state, 0).battlefield[0]?.counters).toEqual({ charge: 4 });
    castOne(g);
    g.act(0).accept();
    g.passAll();
    expect(getView(g.state, 0).battlefield[0]?.name).toBe('Primal Wellspring');
  });
});

// Food Chain: "Exile a creature you control: Add X mana of any one color, where X is 1 plus the exiled creature's mana value. Spend this mana only to cast creature spells."
// Pins: CR 605.3b (a mana ability, costs paid as it is activated), CR 202.3 (mana value as the creature last was), CR 106.6 (the restriction on spending).
describe('Food Chain', () => {
  const CHAIN = real('Food Chain');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
  });
  const giant = parsed('SYNTHETIC Giant', 'Creature — Giant', '', {
    manaCost: '{2}{G}',
    power: '3',
    toughness: '3',
  });
  const zap = parsed('SYNTHETIC Zap', 'Instant', 'You gain 1 life.', { manaCost: '{G}' });
  const build = (creatures: string[]) =>
    scenario()
      .define(CHAIN)
      .define(bear)
      .define(giant)
      .define(zap)
      .seat(0)
      .library('Forest', { count: 4 })
      .hand(giant.name, zap.name)
      .battlefield(CHAIN.name, ...creatures)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
  const activations = (g: ReturnType<typeof build>) =>
    g.legalActions(0).filter((a) => a.kind === 'activateAbility');

  test('exiling a creature adds one more than its mana value, for creature spells only', () => {
    const g = build([bear.name]);
    const green = activations(g).find((a) => a.color === 'G');
    expect(activations(g)).toHaveLength(5);
    if (green === undefined) throw new Error('no green play');
    g.act(0).choose(green);
    g.expect.pool(0, { G: 3 });
    // The restricted mana pays for the Giant and not for the instant.
    const casts = g.legalActions(0).filter((a) => a.kind === 'castSpell');
    expect(casts).toEqual([{ kind: 'castSpell', object: g.state.seats[0]?.hand[0] }]);
    g.act(0).cast(giant.name).pay();
    g.passAll();
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).toContain(giant.name);
    g.expect.invariants();
  });

  test('with two creatures there is a play for each and each color; with none there is none', () => {
    expect(activations(build([bear.name, giant.name]))).toHaveLength(10);
    expect(activations(build([]))).toHaveLength(0);
  });
});

// Lightning, Army of One: "First strike, trample, lifelink. Stagger — Whenever Lightning deals combat damage to a player, until your next turn, if a source would deal damage to that
// player or a permanent that player controls, it deals double that damage instead."
// Pins: CR 614.1a, 616.1 (a replacement of the damage), CR 611.2a (until your next turn), the other players unaffected.
describe('Lightning, Army of One', () => {
  const LIGHTNING = real('Lightning, Army of One');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
  const zap = parsed('SYNTHETIC Zap', 'Instant', '~ deals 1 damage to any target.', {
    manaCost: '{0}',
  });

  test('after the hit, damage to that player is doubled and damage to another is not, until your next turn', () => {
    const g = scenario({ seats: 3 })
      .define(LIGHTNING)
      .define(bear)
      .define(zap)
      .seat(0)
      .library('Plains', { count: 4 })
      .hand(zap.name, zap.name, zap.name)
      .battlefield(LIGHTNING.name, bear.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    const life = (seat: number) => g.state.seats[seat]?.life;
    g.advanceTo('declareAttackers');
    g.act(0).attack([LIGHTNING.name, bear.name], { player: 1 });
    g.advanceTo('postcombatMain');
    // Lightning's first strike damage (3) is dealt before the doubling starts; the Bear's 2 are doubled.
    expect(life(1)).toBe(40 - 3 - 4);
    const hit = (target: 1 | 2) => {
      g.act(0)
        .cast({ name: zap.name, nth: 0 })
        .targets([{ player: target }])
        .pay();
      g.passAll();
    };
    hit(1);
    hit(2);
    expect(life(1)).toBe(31);
    expect(life(2)).toBe(39);
    g.expect.invariants();
    while (g.state.turn.activeSeat !== 0 || g.state.turn.step !== 'draw') {
      g.advanceTo(g.state.turn.step === 'upkeep' ? 'draw' : 'upkeep');
    }
    hit(1);
    expect(life(1)).toBe(30);
  });
});

// Dance of the Dead: "Enchant creature card in a graveyard. When this Aura enters, ... Put enchanted creature card onto the battlefield tapped under your control and attach this Aura to it. When
// this Aura leaves the battlefield, that creature's controller sacrifices it. Enchanted creature gets +1/+1 and doesn't untap ... At the beginning of the upkeep of enchanted creature's
// controller, that player may pay {1}{B}. If the player does, untap that creature."
// Pins: CR 110.5b (enters tapped), CR 502.3 (does not untap), CR 608.2d (the payment).
describe('Dance of the Dead', () => {
  const DANCE = real('Dance of the Dead');
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });

  test('returns the creature tapped, and its controller may pay at their upkeep to untap it', () => {
    const g = scenario({ seats: 3 })
      .define(DANCE)
      .define(bear)
      .seat(0)
      .library('Swamp', { count: 4 })
      .hand(DANCE.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library('Forest', { count: 4 })
      .graveyard(bear.name)
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DANCE.name).targets([bear.name]).pay();
    g.passAll();
    const view = () => getView(g.state, 0).battlefield.find((o) => o.name === bear.name);
    expect(view()).toMatchObject({ tapped: true, power: 3, toughness: 3 });
    const toMyDraw = () => {
      while (g.state.turn.activeSeat !== 0 || g.state.turn.step !== 'upkeep') {
        g.advanceTo(g.state.turn.step === 'upkeep' ? 'draw' : 'upkeep');
      }
    };
    g.advanceTo('end');
    toMyDraw();
    expect(view()?.tapped).toBe(true);
    g.passAll();
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    expect(view()?.tapped).toBe(false);
    g.expect.invariants();
  });
});
