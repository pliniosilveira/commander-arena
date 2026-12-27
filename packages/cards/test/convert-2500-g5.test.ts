// The last cards of the top 2,500, group 5: tokens, copies, sagas and planeswalkers. Each card is the real text of the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { settle } from './convert-2000-g5-helpers';
import { parsed } from './convert-grammar-helpers';

const pt = (p: string) => ({ power: p, toughness: p });
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { ...pt('2'), manaCost: '{1}{G}' });
const ogre = parsed('SYNTHETIC Ogre', 'Creature — Ogre', '', { ...pt('5'), manaCost: '{4}{G}' });

const seen = (g: ScenarioGame, name: string) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === name);
const life = (g: ScenarioGame, seat = 0) => g.state.seats[seat]?.life;

// Song of Totentanz: "Create X 1/1 black Rat creature tokens with "This token can't block." Creatures you control gain haste until end of turn."
// Pins: CR 111.1, 111.10, 509.1b, 611.2c (the creatures there as it resolves).
describe('Song of Totentanz', () => {
  const SONG = real('Song of Totentanz');

  test('X Rats that cannot block, and every creature the caster controls then has haste', () => {
    const g = scenario({ seats: 3 })
      .define(SONG)
      .define(bear)
      .seat(0)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', bear.name)
      .hand(SONG.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SONG.name).x(3).pay();
    settle(g);
    const rats = seen(g, 'Rat');
    expect(rats).toHaveLength(3);
    for (const rat of rats) {
      expect(rat.keywords).toContain('haste');
      expect(rat.oracleText).toContain("can't block");
    }
    expect(seen(g, bear.name)[0]?.keywords).toContain('haste');
    g.advanceTo('declareAttackers');
    g.expect.invariants();
  });
});

// Summon: Knights of Round: chapters I to IV make three Knights each, V pumps the other creatures and puts indestructible counters on them.
// Pins: CR 714.2b, 714.2c (chapter abilities), CR 122.1b (keyword counters), CR 611.2c.
describe('Summon: Knights of Round', () => {
  const KNIGHTS = real('Summon: Knights of Round');

  test('the fifth chapter pumps the other creatures and gives each an indestructible counter', () => {
    const g = scenario({ seats: 4 })
      .define(KNIGHTS)
      .define(bear)
      .seat(0)
      .battlefield(KNIGHTS.name, { counters: { lore: 4 } })
      .battlefield(bear.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(bear.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .seat(3)
      .library('Swamp', { count: 6 })
      .at('upkeep', { active: 0 })
      .build();
    g.advanceTo('precombatMain');
    settle(g);
    const bears = seen(g, bear.name);
    const mine = bears.find((b) => b.controller === 0);
    const theirs = bears.find((b) => b.controller === 1);
    expect([mine?.power, mine?.toughness]).toEqual([4, 4]);
    expect(mine?.keywords).toContain('indestructible');
    expect([theirs?.power, theirs?.toughness]).toEqual([2, 2]);
    expect(theirs?.keywords).not.toContain('indestructible');
    g.expect.invariants();
  });
});

// Liliana of the Dark Realms, the second ability: "Target creature gets +X/+X or -X/-X until end of turn, where X is the number of Swamps you control."
// Pins: CR 606.4, 608.2d (which change is chosen as it resolves), 608.2h (the Swamps counted as it resolves).
describe('Liliana of the Dark Realms', () => {
  const LILIANA = real('Liliana of the Dark Realms');
  const board = () =>
    scenario({ seats: 3 })
      .define(LILIANA)
      .define(ogre)
      .seat(0)
      .battlefield(LILIANA.name, { counters: { loyalty: 5 } })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library('Swamp', { count: 6 })
      .seat(1)
      .battlefield(ogre.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('-X/-X kills a creature whose toughness is at most the number of Swamps', () => {
    const g = board();
    g.act(0).activate(LILIANA.name, { ability: 1, targets: [ogre.name] });
    g.passAll();
    g.act(0).chooseOption('-X/-X');
    settle(g);
    expect(seen(g, ogre.name)).toHaveLength(0);
    g.expect.invariants();
  });

  test('+X/+X adds the number of Swamps', () => {
    const g = board();
    g.act(0).activate(LILIANA.name, { ability: 1, targets: [ogre.name] });
    g.passAll();
    g.act(0).chooseOption('+X/+X');
    settle(g);
    expect(seen(g, ogre.name)[0]?.power).toBe(10);
  });
});

// Weaver of Harmony: "{G}, {T}: Copy target activated or triggered ability you control from an enchantment source. You may choose new targets for the copy."
// Pins: CR 707.10, 707.10c, 113.7a (the source of an ability).
describe('Weaver of Harmony', () => {
  const WEAVER = real('Weaver of Harmony');
  const fountain = parsed('SYNTHETIC Fountain', 'Enchantment', '{1}: You gain 2 life.');
  const rod = parsed('SYNTHETIC Rod', 'Artifact', '{1}: You gain 3 life.');
  const board = () =>
    scenario({ seats: 3 })
      .define(WEAVER)
      .define(fountain)
      .define(rod)
      .seat(0)
      .life(20)
      .battlefield(WEAVER.name, fountain.name, rod.name, 'Forest', 'Forest', 'Forest', 'Forest')
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test("an enchantment's ability is copied", () => {
    const g = board();
    g.act(0).activate(fountain.name, { pay: true });
    const ability = g.state.stack.at(-1) ?? '';
    g.act(0).activate(WEAVER.name, { pay: true, targets: [ability] });
    settle(g);
    expect(life(g)).toBe(24);
    g.expect.invariants();
  });

  test("an artifact's ability is no target", () => {
    const g = board();
    g.act(0).activate(rod.name, { pay: true });
    const ability = g.state.stack.at(-1) ?? '';
    expect(() => g.act(0).activate(WEAVER.name, { pay: true, targets: [ability] })).toThrow();
  });
});

// Kozilek's Command: two of four modes with the same X.
// Pins: CR 700.2, 601.2b-c (modes, then targets), 701.22a (a target player's scry), 107.3a (the X), 111.10.
describe("Kozilek's Command", () => {
  const COMMAND = real("Kozilek's Command");
  const waste = parsed('SYNTHETIC Waste', 'Land', '{T}: Add {C}.');
  const board = () =>
    scenario({ seats: 4 })
      .define(COMMAND)
      .define(waste)
      .define(bear)
      .define(ogre)
      .seat(0)
      .battlefield(waste.name, waste.name, waste.name, waste.name, waste.name)
      .hand(COMMAND.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .graveyard(bear.name)
      .seat(2)
      .battlefield(bear.name, ogre.name)
      .library('Swamp', { count: 6 })
      .graveyard(ogre.name)
      .seat(3)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('X Spawn for one player, and another player scries X and draws', () => {
    const g = board();
    g.act(0)
      .cast(COMMAND.name)
      .modes(0, 1)
      .x(3)
      .targets([{ player: 1 }, { player: 2 }])
      .pay();
    g.passAll();
    const scry = g.state.pending;
    expect(scry?.kind).toBe('arrangeCards');
    expect(scry?.seat).toBe(2);
    if (scry?.kind !== 'arrangeCards') return;
    expect(scry.cards).toHaveLength(3);
    g.act(2).arrange({ top: scry.cards, other: [] });
    settle(g);
    expect(seen(g, 'Eldrazi Spawn').map((s) => s.controller)).toEqual([1, 1, 1]);
    expect(g.state.seats[2]?.hand).toHaveLength(1);
    g.expect.invariants();
  });

  test('a creature of mana value X or less is exiled, and up to X cards from any graveyards', () => {
    const g = board();
    g.act(0)
      .cast(COMMAND.name)
      .modes(2, 3)
      .x(3)
      .targets([
        { name: bear.name, seat: 2, zone: 'battlefield' },
        { name: bear.name, zone: 'graveyard' },
        { name: ogre.name, zone: 'graveyard' },
      ])
      .pay();
    settle(g);
    expect(seen(g, bear.name)).toHaveLength(0);
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
    g.expect.invariants();
  });
});

// Electroduplicate: a token copy with haste and "At the beginning of the end step, sacrifice this token.", with flashback.
// Pins: CR 707.2, 707.9a, 707.9b (the exceptions are copiable), CR 513.1a (the end step), CR 702.34a (flashback).
describe('Electroduplicate', () => {
  const ELECTRO = real('Electroduplicate');

  test('the copy has haste and is sacrificed at the end step, and the card can be flashed back', () => {
    const g = scenario({ seats: 3 })
      .define(ELECTRO)
      .define(bear)
      .seat(0)
      .battlefield(bear.name)
      .battlefield(
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
      )
      .hand(ELECTRO.name)
      .library('Island', { count: 6 })
      .seat(1)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ELECTRO.name, { targets: [bear.name], pay: true });
    settle(g);
    const copies = seen(g, bear.name);
    expect(copies).toHaveLength(2);
    expect(copies.filter((c) => c.keywords.includes('haste'))).toHaveLength(1);
    g.act(0).cast(ELECTRO.name, {
      alternative: 'flashback',
      targets: [`${bear.name}[0]`],
      pay: true,
    });
    settle(g);
    expect(seen(g, bear.name)).toHaveLength(3);
    g.advanceTo('end');
    settle(g);
    expect(seen(g, bear.name)).toHaveLength(1);
    expect(getView(g.state, 0).exile.map((c) => c.name)).toEqual([ELECTRO.name]);
    g.expect.invariants();
  });
});

// Summon: Primal Odin: I destroys a creature of an opponent, II gives Odin "that player loses the game", III draws two and each player loses 2.
// Pins: CR 714.2, 611.2a (the grant has no duration), 510.3a, 104.3e, 800.4a (a losing player leaves; the others play on).
describe('Summon: Primal Odin', () => {
  const ODIN = real('Summon: Primal Odin');
  const board = (lore: number) =>
    scenario({ seats: 4 })
      .define(ODIN)
      .define(bear)
      .seat(0)
      .life(20)
      .battlefield(ODIN.name, { counters: { lore } })
      .library('Island', { count: 6 })
      .seat(1)
      .life(20)
      .battlefield(bear.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .life(20)
      .library('Swamp', { count: 6 })
      .seat(3)
      .life(20)
      .library('Swamp', { count: 6 })
      .at('upkeep', { active: 0 })
      .build();

  test('the second chapter makes its combat damage lose the game for that player', () => {
    const g = board(1);
    g.advanceTo('precombatMain');
    settle(g);
    g.advanceTo('declareAttackers');
    g.act(0).attack(ODIN.name, { player: 2 });
    g.advanceTo('postcombatMain');
    settle(g);
    expect(g.state.seats[2]?.hasLost).toBeTruthy();
    expect(g.state.seats[1]?.hasLost).toBeFalsy();
    expect(g.state.seats[3]?.hasLost).toBeFalsy();
    g.expect.invariants();
  });

  test('the third chapter draws two cards and each player loses 2 life', () => {
    const g = board(2);
    g.advanceTo('precombatMain');
    settle(g);
    expect([0, 1, 2, 3].map((s) => life(g, s))).toEqual([18, 18, 18, 18]);
    // The card of the draw step, and two.
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    expect(seen(g, ODIN.name)).toHaveLength(0);
  });
});

// Ral, Crackling Wit: a loyalty counter for each noncreature spell; the last ability draws three and gives an emblem that gives storm to instants and sorceries.
// Pins: CR 114.4, 613.1f, 702.40a; rulings: the copies are not cast, and every spell cast before this turn counts.
describe('Ral, Crackling Wit', () => {
  const RAL = real('Ral, Crackling Wit');
  const zap = parsed('SYNTHETIC Zap', 'Instant', '~ deals 1 damage to any target.', {
    manaCost: '{R}',
  });

  test('the emblem gives storm to the instants cast after it', () => {
    const g = scenario({ seats: 3 })
      .define(RAL)
      .define(zap)
      .seat(0)
      .battlefield(RAL.name, { counters: { loyalty: 10 } })
      .battlefield('Mountain', 'Mountain')
      .hand(zap.name, zap.name)
      .library('Island', { count: 10 })
      .seat(1)
      .life(20)
      .library('Forest', { count: 6 })
      .seat(2)
      .life(20)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${zap.name}[0]`, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(life(g, 1)).toBe(19);
    g.act(0).activate(RAL.name, { ability: 3 });
    settle(g);
    expect(g.state.seats[0]?.hand).toHaveLength(4);
    g.act(0).cast(zap.name, { targets: [{ player: 2 }], pay: true });
    // The storm trigger and Ral's own trigger of the same cast.
    g.act(0).orderTriggers(0, 1);
    for (let i = 0; i < 8 && g.state.pending?.kind === 'priority'; i += 1) g.passAll();
    // The copy of the storm trigger asks for new targets.
    g.act(0).chooseTargets({ player: 2 });
    settle(g);
    // One spell was cast before it this turn: one copy and the spell.
    expect(life(g, 2)).toBe(18);
    g.expect.invariants();
  });
});

// Rise of the Witch-king: "Each player sacrifices a creature of their choice. If you sacrificed a creature this way, you may return another permanent card from your graveyard to the battlefield."
// Pins: CR 101.4, 701.21a, 608.2c, 400.7; ruling: the creature sacrificed cannot be returned.
describe('Rise of the Witch-king', () => {
  const RISE = real('Rise of the Witch-king');
  const shrine = parsed('SYNTHETIC Shrine', 'Enchantment', '', { manaCost: '{2}' });
  const board = (mine: readonly string[]) =>
    scenario({ seats: 3 })
      .define(RISE)
      .define(bear)
      .define(ogre)
      .define(shrine)
      .seat(0)
      .battlefield(...mine, 'Swamp', 'Swamp', 'Forest', 'Forest')
      .hand(RISE.name)
      .graveyard(shrine.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(bear.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .battlefield(ogre.name)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('each player sacrifices, and the caster returns another permanent card', () => {
    const g = board([bear.name]);
    g.act(0).cast(RISE.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'choosePermanent') g.act(d.seat).choosePermanents(bear.name);
    const choice = g.state.pending;
    expect(choice?.kind).toBe('chooseCards');
    if (choice?.kind !== 'chooseCards') return;
    expect(choice.legal).toHaveLength(1);
    g.act(0).chooseCards(shrine.name);
    settle(g);
    expect(seen(g, shrine.name)).toHaveLength(1);
    expect(seen(g, bear.name)).toHaveLength(0);
    expect(seen(g, ogre.name)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a caster with no creature returns nothing', () => {
    const g = board([]);
    g.act(0).cast(RISE.name, { pay: true });
    settle(g);
    expect(seen(g, shrine.name)).toHaveLength(0);
    expect(seen(g, ogre.name)).toHaveLength(0);
  });
});

// Season of Weaving: "Choose up to five {P} worth of modes." Draw a card; choose an artifact or creature you control and copy it; bounce each nonland, nontoken permanent.
// Pins: CR 700.2i, 608.2d, 707.2; ruling: the copy mode is no target, chosen as the spell resolves.
describe('Season of Weaving', () => {
  const SEASON = real('Season of Weaving');
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{2}' });

  test('the copy mode may take an artifact, and the last mode leaves the tokens', () => {
    const g = scenario({ seats: 4 })
      .define(SEASON)
      .define(trinket)
      .define(bear)
      .seat(0)
      .battlefield(trinket.name, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .hand(SEASON.name)
      .library('Island', { count: 6 })
      .seat(1)
      .battlefield(bear.name)
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .seat(3)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SEASON.name);
    g.act(0).chooseModes(1, 2);
    g.act(0).payAuto();
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'choosePermanent') g.act(0).choosePermanents(trinket.name);
    settle(g);
    // The token copy stays; the nontoken artifact and creature go to their owners' hands.
    expect(seen(g, trinket.name)).toHaveLength(1);
    expect(seen(g, bear.name)).toHaveLength(0);
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    g.expect.invariants();
  });
});

// Ichormoon Gauntlet: planeswalkers you control have "[0]: Proliferate" and "[−12]: Take an extra turn after this one."; a noncreature spell adds a counter of a kind on a permanent.
// Pins: CR 113.6, 606.3, 122.1, 608.2d; ruling: one loyalty ability of a planeswalker each turn.
describe('Ichormoon Gauntlet', () => {
  const GAUNTLET = real('Ichormoon Gauntlet');
  const walker = parsed('SYNTHETIC Walker', 'Legendary Planeswalker — Test', '+1: Draw a card.', {
    manaCost: '{2}',
    loyalty: '3',
  });
  const charm = parsed('SYNTHETIC Charm', 'Instant', 'Draw a card.', { manaCost: '{U}' });

  test('the planeswalker has the abilities, and a noncreature spell adds a counter', () => {
    const g = scenario({ seats: 3 })
      .define(GAUNTLET)
      .define(walker)
      .define(charm)
      .define(bear)
      .seat(0)
      .battlefield(GAUNTLET.name, 'Island')
      .battlefield(walker.name, { counters: { loyalty: 12 } })
      .hand(charm.name)
      .library('Island', { count: 8 })
      .seat(1)
      .battlefield(bear.name, { counters: { '+1/+1': 1 } })
      .library('Forest', { count: 6 })
      .seat(2)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(charm.name, { pay: true });
    g.act(0).chooseTargets({ name: bear.name, seat: 1, zone: 'battlefield' });
    settle(g);
    expect(seen(g, bear.name)[0]?.counters?.['+1/+1']).toBe(2);
    const turn = g.state.turn.number;
    g.act(0).activate(walker.name, { ability: 2 });
    settle(g);
    expect(seen(g, walker.name)).toHaveLength(0);
    g.advanceTo('upkeep');
    expect(g.state.turn.number).toBe(turn + 1);
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.invariants();
  });
});

// Kozilek, the Broken Reality: up to two target players each manifest two cards from their hands, and the caster draws a card for each.
// Pins: CR 603.3d, 101.4, 701.40a, 608.2c; ruling: a player with one card manifests it.
describe('Kozilek, the Broken Reality', () => {
  const KOZILEK = real('Kozilek, the Broken Reality');
  const lands = Array.from({ length: 9 }, () => 'Wastes');
  const waste = parsed('Wastes', 'Basic Land', '{T}: Add {C}.');

  test('two players manifest, one of them with one card, and the caster draws for each', () => {
    const g = scenario({ seats: 4 })
      .define(KOZILEK)
      .define(waste)
      .define(bear)
      .define(ogre)
      .seat(0)
      .battlefield(...lands)
      .hand(KOZILEK.name)
      .library('Island', { count: 8 })
      .seat(1)
      .hand(bear.name, ogre.name, 'Forest')
      .library('Forest', { count: 6 })
      .seat(2)
      .hand(ogre.name)
      .library('Swamp', { count: 6 })
      .seat(3)
      .hand(bear.name)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(KOZILEK.name, { pay: true });
    g.act(0).chooseTargets({ player: 1 }, { player: 2 });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect(d.seat).toBe(1);
    expect(d.max).toBe(2);
    expect(d.min).toBe(2);
    expect(d.prompt).toBe('Choose 2 cards from your hand to manifest');
    g.act(1).chooseCards(bear.name, ogre.name);
    settle(g);
    const faceDown = (seat: number) =>
      getView(g.state, 0).battlefield.filter((c) => c.faceDown === true && c.controller === seat);
    expect(faceDown(1)).toHaveLength(2);
    expect(faceDown(2)).toHaveLength(1);
    expect(faceDown(3)).toHaveLength(0);
    // Three cards manifested: three cards drawn.
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    g.expect.invariants();
  });
});
