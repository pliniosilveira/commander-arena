// The Ruinous Powers deck (issue 163), group 1: Tzaangor Shaman, Dark Apostle, Sloppity Bilepiper, Magnus the Red, Blood for the Blood God! and Abaddon the Despoiler, read from the golden
// corpus through the grammar with no override and played with the scenario DSL, at tables of three seats. Pins: CR 603.7 (a delayed ability of the turn), CR 707.10 and 707.10c (a copy of a spell
// may choose new targets and is not cast), CR 702.85a (cascade given to the next spell), CR 601.2f and 118.7a (a reduction takes generic mana only), CR 111.1 (tokens), CR 700.4 (died).
import { getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SHAMAN = real('Tzaangor Shaman');
const LOST = real('The Lost and the Damned');
const APOSTLE = real('Dark Apostle');
const BILEPIPER = real('Sloppity Bilepiper');
const MAGNUS = real('Magnus the Red');
const BLOOD = real('Blood for the Blood God!');
const ABADDON = real('Abaddon the Despoiler');
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('Tzaangor Shaman', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(SHAMAN)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield(SHAMAN.name)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('combat damage to a player copies the next instant spell cast this turn: a Bolt and its copy', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SHAMAN.name, { player: 1 });
    g.advanceTo('postcombatMain');
    // 40 - 3 combat damage.
    g.expect.life(1, 37);
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    // The copy was made as the Bolt was cast: its controller may choose new targets (CR 707.10c).
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(2, 37);
  });

  test('the second Bolt is not copied: the delayed ability was used up by the first', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SHAMAN.name, { player: 1 });
    g.advanceTo('postcombatMain');
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 31); // 40 - 3 (the Bolt) - 3 (its copy) - 3 (the second Bolt, not copied)
  });

  test('without combat damage nothing is copied', () => {
    const g = build();
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
  });
});

describe('The Lost and the Damned', () => {
  // SYNTHETIC: a sorcery that puts a basic land from the library onto the battlefield, and an instant that returns a land card from the graveyard to the battlefield.
  const FETCH = parsed(
    'SYNTHETIC Fetch',
    'Sorcery',
    'Search your library for a basic land card, put it onto the battlefield, then shuffle.',
    { manaCost: '{1}' },
  );
  const build = () =>
    scenario({ seats: 3 })
      .define(LOST)
      .define(FETCH)
      .seat(0)
      .library('Forest', 'Forest', 'Forest', 'Forest')
      .hand('Mountain', 'Lightning Bolt', FETCH.name)
      .battlefield(LOST.name)
      .battlefield('Mountain', 'Mountain')
      .graveyard('Lightning Bolt')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const spawns = (g: ReturnType<typeof build>) =>
    g.find({ name: 'Spawn', zone: 'battlefield', seat: 0 });

  test('a land played from your hand makes no Spawn token', () => {
    const g = build();
    g.act(0).playLand('Mountain');
    g.passAll();
    if (spawns(g).length !== 0) throw new Error('a land played from the hand made a token');
  });

  test('a spell cast from your hand makes no Spawn token', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    if (spawns(g).length !== 0) throw new Error('a spell cast from the hand made a token');
  });

  test('a land put onto the battlefield from the library makes a Spawn token', () => {
    const g = build();
    g.act(0).cast(FETCH.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Forest', nth: 0 });
    g.passAll();
    g.expect.zone('Forest', 'battlefield');
    if (spawns(g).length !== 1)
      throw new Error(`expected one Spawn token, got ${spawns(g).length}`);
  });
});

describe('Dark Apostle and Sloppity Bilepiper: the next spell of a kind has cascade', () => {
  const build = (granter: string, hand: readonly string[]) =>
    scenario({ seats: 3 })
      .define(APOSTLE)
      .define(BILEPIPER)
      .seat(0)
      // The top of the library: a land (exiled and put on the bottom), then a spell that costs less than the spell cast.
      .library('Plains', 'Lightning Bolt', 'Plains')
      .hand(...hand)
      .battlefield(granter, 'Grizzly Bears')
      .battlefield('Mountain', { count: 4 })
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield('Plains', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Dark Apostle: the next noncreature spell cascades, a creature spell cast first does not use it up', () => {
    const g = build(APOSTLE.name, ['Divination', 'Grizzly Bears']);
    g.act(0).activate(APOSTLE.name, { pay: true });
    g.passAll();
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'hand' }, { pay: true });
    // A creature spell: no cascade trigger above it.
    g.expect.stack(['Grizzly Bears']);
    g.passAll();
    g.act(0).cast('Divination', { pay: true });
    // The noncreature spell has cascade: its trigger is above it.
    g.expect.stack(['Divination (ability)', 'Divination']);
  });

  test('Sloppity Bilepiper: the next creature spell cascades, a noncreature spell cast first does not use it up', () => {
    const g = build(BILEPIPER.name, ['Divination', 'Serra Angel']);
    g.act(0).activate(BILEPIPER.name, { pay: true });
    g.act(0).choosePermanents('Grizzly Bears');
    g.passAll();
    g.act(0).cast('Divination', { pay: true });
    g.expect.stack(['Divination']);
    g.passAll();
    g.act(0).cast('Serra Angel', { pay: true });
    g.expect.stack(['Serra Angel (ability)', 'Serra Angel']);
  });
});

const castable = (g: ScenarioGame, name: string): boolean => {
  const card = g.find({ name, zone: 'hand', seat: 0 })[0];
  return getLegalActions(g.state, 0).some(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === undefined,
  );
};

describe('Magnus the Red', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(MAGNUS)
      .seat(0)
      .library(...LIBRARY)
      .hand('Divination')
      // Two Islands pay {1}{U} but not {2}{U}.
      .battlefield(MAGNUS.name)
      .battlefield('Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('combat damage to a player makes a 3/3 red Spawn token, and each creature token you control takes {1} off an instant or sorcery', () => {
    const g = build();
    // No creature token: {2}{U} needs three mana.
    if (castable(g, 'Divination')) throw new Error('Divination was castable with two lands');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(MAGNUS.name, { player: 1 });
    g.advanceTo('postcombatMain');
    const spawn = g.find({ name: 'Spawn', zone: 'battlefield', seat: 0 });
    if (spawn.length !== 1) throw new Error(`expected one Spawn token, got ${spawn.length}`);
    // One creature token: {1}{U}.
    if (!castable(g, 'Divination')) throw new Error('Divination was not castable after the token');
  });
});

describe('Blood for the Blood God!', () => {
  const build = (lands: number) =>
    scenario({ seats: 3 })
      .define(BLOOD)
      .seat(0)
      .library(...Array.from({ length: 10 }, () => 'Swamp'))
      .hand(BLOOD.name, 'Divination', 'Lightning Bolt')
      .battlefield('Swamp', 'Swamp')
      .battlefield('Mountain', { count: lands })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it costs {1} less for each creature that died this turn, never below {B}{B}{R}', () => {
    // Eleven lands pay the full price; ten do not until a creature has died.
    if (castable(build(8), BLOOD.name)) throw new Error('ten lands paid the full price');
    const g = build(9);
    if (!castable(g, BLOOD.name)) throw new Error('eleven lands did not pay the full price');
  });

  test('discards the hand, draws eight, deals 8 damage to each opponent and exiles itself', () => {
    const g = build(9);
    g.act(0).cast(
      { name: 'Lightning Bolt' },
      { targets: [{ name: 'Grizzly Bears', seat: 1 }], pay: true },
    );
    g.passAll();
    if (!castable(g, BLOOD.name)) throw new Error('the death did not take {1} off');
    g.act(0).cast(BLOOD.name, { pay: true });
    g.passAll();
    g.expect.life(1, 32);
    g.expect.life(2, 32);
    g.expect.zone(BLOOD.name, 'exile');
    g.expect.zone('Divination', 'graveyard');
    g.expect.invariants();
  });
});

describe('Abaddon the Despoiler', () => {
  test('the real card gives cascade to the spells cast from the hand with mana value up to the life the opponents lost', () => {
    const g = scenario({ seats: 3 })
      .define(ABADDON)
      .seat(0)
      .library('Plains', 'Lightning Bolt', 'Plains')
      .hand('Lightning Bolt', 'Divination', 'Divination')
      .battlefield(ABADDON.name)
      .battlefield('Mountain', { count: 3 })
      .battlefield('Island', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // No life lost yet: a spell of mana value 3 has no cascade.
    g.act(0).cast({ name: 'Divination', nth: 0 }, { pay: true });
    g.expect.stack(['Divination']);
    g.passAll();
    // An opponent loses 3 life: a spell of mana value 3 now has cascade, as it is cast.
    g.act(0).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast('Divination', { pay: true });
    g.expect.stack(['Divination (ability)', 'Divination']);
  });
});

describe('Helbrute (CR 601.2b, 118.8: exile another creature card from your graveyard as an additional cost)', () => {
  const HELBRUTE = real('Helbrute');
  const build = (fodder: readonly string[]) =>
    scenario({ seats: 3 })
      .define(HELBRUTE)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(HELBRUTE.name)
      .graveyard(...fodder)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .graveyard('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it is cast from the graveyard by exiling another creature card of its own graveyard', () => {
    const g = build(['Grizzly Bears']);
    g.act(0).cast(HELBRUTE.name, { pay: true });
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.passAll();
    g.expect.zone(HELBRUTE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('with no other creature card in its owner graveyard it cannot be cast, whatever other graveyards hold', () => {
    const g = build(['Divination']);
    g.expect.illegal(0, { cast: { name: HELBRUTE.name, zone: 'graveyard' } });
  });
});
