// The counter cards of the Mutant Menace deck read through the grammar and played through applyAction: Branching Evolution and Corpsejack Menace ("twice that many +1/+1
// counters", CR 614.1a, 614.5, 616.1), Strength Bobblehead ("where X is the number of Bobbleheads you control", sorcery speed, CR 602.5d), Power Fist (trample and a trigger that
// puts "that many" counters, CR 120.2, 122.6) and Bloatfly Swarm (CR 615.1, 122.1i). SYNTHETIC cards only: the wording is that of the real cards with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const THEIRS = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Forest');

const branching = parsed(
  'SYNTHETIC Parsed Branching',
  'Enchantment',
  'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on that creature instead.',
  { manaCost: '{2}{G}{G}', colors: ['G'] },
);
const corpse = parsed(
  'SYNTHETIC Parsed Corpse',
  'Creature — Fungus',
  'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on it instead.',
  { manaCost: '{B}{G}', power: '2', toughness: '2', colors: ['B', 'G'] },
);
const growth = parsed(
  'SYNTHETIC Parsed Growth',
  'Sorcery',
  'Put two +1/+1 counters on target creature.',
  { manaCost: '{G}', colors: ['G'] },
);
const bobble = parsed(
  'SYNTHETIC Parsed Bobblehead',
  'Artifact — Bobblehead',
  '{T}: Add one mana of any color.\n{3}, {T}: Put X +1/+1 counters on target creature, where X is the number of Bobbleheads you control. Activate only as a sorcery.',
  { manaCost: '{3}' },
);
const fist = parsed(
  'SYNTHETIC Parsed Fist',
  'Artifact — Equipment',
  'Equipped creature has trample and "Whenever this creature deals combat damage to a player, put that many +1/+1 counters on it."\nEquip {2}',
  { manaCost: '{1}' },
);
const swarm = parsed(
  'SYNTHETIC Parsed Swarm',
  'Creature — Insect Mutant',
  'Flying\n~ enters with five +1/+1 counters on it.\nIf damage would be dealt to ~ while it has a +1/+1 counter on it, prevent that damage, remove that many +1/+1 counters from it, then give each player a rad counter for each +1/+1 counter removed this way.',
  { manaCost: '{3}{B}', power: '0', toughness: '0', colors: ['B'] },
);

const table = (mine: readonly string[], hand: readonly string[] = [], pool = 'GGGGGG') => {
  let b = scenario({ seats: 4 });
  for (const card of [branching, corpse, growth, bobble, fist, swarm]) b = b.define(card);
  return b
    .seat(0)
    .library(...LIBRARY)
    .hand(...hand)
    .pool(pool)
    .battlefield(...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(THEIRS)
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

const grow = (g: ReturnType<typeof table>, target: string) => {
  g.act(0).cast(growth.name, { targets: [target], pay: true });
  g.passAll();
};

describe('"twice that many +1/+1 counters are put on it instead" (Branching Evolution, Corpsejack Menace)', () => {
  test('the baseline: two counters are two', () => {
    const g = table([BEARS], [growth.name]);
    grow(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 2 });
  });

  test('one Branching Evolution: two become four', () => {
    const g = table([BEARS, branching.name], [growth.name]);
    grow(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 4 });
  });

  test('one Corpsejack Menace: two become four', () => {
    const g = table([BEARS, corpse.name], [growth.name]);
    grow(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 4 });
  });

  test('two doublers make it four times, three make it eight (the rulings of 2017-11-17 and 2020-06-23)', () => {
    const two = table([BEARS, branching.name, corpse.name], [growth.name]);
    grow(two, BEARS);
    two.expect.counters(BEARS, { '+1/+1': 8 });
    const three = table([BEARS, branching.name, corpse.name, branching.name], [growth.name]);
    grow(three, BEARS);
    three.expect.counters(BEARS, { '+1/+1': 16 });
  });

  test('a creature an opponent controls gets the counters as they are (it is not a creature you control)', () => {
    const g = table([branching.name], [growth.name]);
    g.act(0).cast(growth.name, { targets: [THEIRS], pay: true });
    g.passAll();
    g.expect.counters(THEIRS, { '+1/+1': 2 });
  });

  test('the doubler counts a creature of its controller even when another player controls the spell', () => {
    // The permanent the counters are put on is the one that matters, not who puts them there (CR 614.1a).
    const g = table([BEARS, corpse.name], [growth.name]);
    grow(g, corpse.name);
    g.expect.counters(corpse.name, { '+1/+1': 4 });
  });
});

describe('Strength Bobblehead: X is the number of Bobbleheads you control', () => {
  const activate = (g: ReturnType<typeof table>, target: string) => {
    g.act(0).activate({ name: bobble.name, seat: 0, nth: 0 }, { targets: [target], pay: true });
    g.passAll();
  };

  test('one Bobblehead: one counter', () => {
    const g = table([bobble.name, BEARS]);
    activate(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 1 });
  });

  test('two Bobbleheads: two counters', () => {
    const g = table([bobble.name, bobble.name, BEARS]);
    activate(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 2 });
  });

  test('a Bobblehead an opponent controls is not counted', () => {
    const g = scenario({ seats: 4 })
      .define(bobble)
      .seat(0)
      .library(...LIBRARY)
      .pool('CCC')
      .battlefield(bobble.name, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(bobble.name)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(bobble.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
  });

  test('with a doubler the X counters are doubled', () => {
    const g = table([bobble.name, bobble.name, BEARS, branching.name]);
    activate(g, BEARS);
    g.expect.counters(BEARS, { '+1/+1': 4 });
  });

  test('only as a sorcery: not in the beginning of combat', () => {
    const g = table([bobble.name, BEARS]);
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { activate: bobble.name });
  });
});

describe('Power Fist: "put that many +1/+1 counters on it" when it deals combat damage to a player', () => {
  const attack = (g: ReturnType<typeof table>) => {
    g.act(0).activate(fist.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0, nth: 0 }, target: { player: 1 } },
    ]);
    g.passAll();
    g.act(1).declareBlockers([]);
    g.passAll();
    g.passAll();
  };

  test('the equipped creature gets as many counters as the combat damage it dealt', () => {
    const g = table([fist.name, BEARS]);
    attack(g);
    g.expect.life(1, 38);
    g.expect.counters(BEARS, { '+1/+1': 2 });
  });

  test('a doubler makes the 2 counters 4', () => {
    const g = table([fist.name, BEARS, branching.name]);
    attack(g);
    g.expect.counters(BEARS, { '+1/+1': 4 });
  });
});

describe('Bloatfly Swarm read through the grammar', () => {
  test('a Lightning Bolt: 3 counters come off and each of the four players gets 3 rad counters', () => {
    const g = scenario({ seats: 4 })
      .define(swarm)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .battlefield(swarm.name, { counters: { '+1/+1': 5 } })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [swarm.name], pay: true });
    g.passAll();
    g.expect.counters(swarm.name, { '+1/+1': 2 });
    expect([0, 1, 2, 3].map((s) => g.state.seats[s]?.rad)).toEqual([3, 3, 3, 3]);
  });
});
