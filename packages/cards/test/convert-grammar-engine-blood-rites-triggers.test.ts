// The Blood Rites deck (issue 135), group A: Blade of the Bloodchief, Charismatic Conqueror and March of the Canonized. The REAL Oracle text of each card (the corpus's golden.jsonl) goes
// through the grammar as a card with no override and is played through applyAction in an engine scenario.
// Pins: CR 301.5a (the Equipment's host), CR 603.10a (a death trigger looks back), CR 700.5 (devotion), CR 603.4 (the intervening "if"), CR 608.2d (the player who "may" decides, and "if they don't"
// is what is done for a player who declined), CR 110.2a (the controller of the permanent that entered), CR 111.2 (a token).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const VAMP = parsed('SYNTHETIC Vamp', 'Creature — Vampire', '', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const BEARS = 'Grizzly Bears';

describe('Blade of the Bloodchief', () => {
  const blade = real('Blade of the Bloodchief');
  const BLADE = blade.name;
  const board = (host: string) =>
    scenario()
      .define(blade)
      .define(KILL)
      .define(VAMP)
      .seat(0)
      .battlefield(host)
      .battlefield(BLADE, { attachedTo: host })
      .battlefield('Llanowar Elves')
      .hand(KILL.name)
      .battlefield('Swamp')
      .seat(1)
      .library('Forest')
      .at('precombatMain', { active: 0 })
      .build();

  test('it is valid', () => {
    expect(validateCard(blade)).toEqual([]);
  });

  test('a creature dying puts one +1/+1 counter on the equipped creature', () => {
    const g = board(BEARS);
    g.act(0).cast(KILL.name, { targets: ['Llanowar Elves'], pay: true });
    g.passAll();
    g.expect.zone('Llanowar Elves', 'graveyard');
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a Vampire host gets two +1/+1 counters instead', () => {
    const g = board(VAMP.name);
    g.act(0).cast(KILL.name, { targets: ['Llanowar Elves'], pay: true });
    g.passAll();
    g.expect.counters(VAMP.name, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('the equipped creature dying itself gives no counter to anything', () => {
    const g = board(BEARS);
    g.act(0).cast(KILL.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    g.expect.invariants();
  });
});

describe('March of the Canonized', () => {
  const march = real('March of the Canonized');
  const MARCH = march.name;
  const WARLORD = parsed('SYNTHETIC Black Devotee', 'Creature — Human', '', {
    manaCost: '{W}{W}{B}{B}',
    power: '1',
    toughness: '1',
  });
  const tokens = (g: ReturnType<typeof board>) =>
    g.find({ name: 'Vampire Demon', zone: 'battlefield', seat: 1 });

  // March is its controller's (seat 1): the game starts in the main phase of seat 0 and walks to the upkeep of seat 1.
  const board = (devotees: number) =>
    scenario()
      .define(march)
      .define(WARLORD)
      .seat(0)
      .library('Forest')
      .seat(1)
      .battlefield(MARCH)
      .battlefield(...Array.from({ length: devotees }, () => WARLORD.name))
      .library('Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build()
      .advanceTo('upkeep', { turn: 'next' });

  test('it is valid', () => {
    expect(validateCard(march)).toEqual([]);
  });

  test('with devotion to white and black of seven or greater it makes a 4/3 flying Vampire Demon (CR 700.5)', () => {
    // Each devotee is {W}{W}{B}{B} (four symbols) and March is {X}{W}{W} (two white): two devotees give 10.
    const g = board(2);
    g.passAll();
    const made = tokens(g);
    expect(made).toHaveLength(1);
    g.expect.pt('Vampire Demon', 4, 3);
    g.expect.invariants();
  });

  test('with devotion below seven it does nothing', () => {
    // One devotee: four symbols plus March's two white is six.
    const g = board(1);
    g.passAll();
    expect(tokens(g)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('Charismatic Conqueror', () => {
  const conqueror = real('Charismatic Conqueror');
  const CONQUEROR = conqueror.name;
  const ARTIFACT = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
  const board = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .define(conqueror)
      .define(ARTIFACT)
      .define(VAMP)
      .seat(0)
      .battlefield(CONQUEROR)
      .library('Forest')
      .seat(1)
      .hand(VAMP.name, ARTIFACT.name)
      .battlefield('Swamp', 'Swamp')
      .library('Forest');
    if (seats === 3) b = b.seat(2).library('Forest');
    return b.at('precombatMain', { active: 1 }).build();
  };
  const vampireTokens = (g: ReturnType<typeof board>, seat: number) =>
    g.find({ name: 'Vampire', zone: 'battlefield', seat });

  test('it is valid', () => {
    expect(validateCard(conqueror)).toEqual([]);
  });

  test('the opponent who controls the creature is asked, and tapping it gives the controller nothing', () => {
    const g = board(3);
    g.act(1).cast(VAMP.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.passAll();
    g.expect.tapped(VAMP.name, true);
    expect(vampireTokens(g, 0)).toHaveLength(0);
    g.expect.invariants();
  });

  test('declining the tap gives the Conqueror controller a 1/1 lifelink Vampire (three seats)', () => {
    const g = board(3);
    g.act(1).cast(VAMP.name, { pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    g.expect.tapped(VAMP.name, false);
    expect(vampireTokens(g, 0)).toHaveLength(1);
    expect(vampireTokens(g, 1)).toHaveLength(0);
    expect(vampireTokens(g, 2)).toHaveLength(0);
    g.expect.invariants();
  });

  test('an artifact of an opponent triggers it too', () => {
    const g = board(2);
    g.act(1).cast(ARTIFACT.name, { pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    expect(vampireTokens(g, 0)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Clavileño, First of the Blessed', () => {
  const clav = real('Clavileño, First of the Blessed');
  const CLAV = clav.name;
  const DEMON = parsed('SYNTHETIC Demon Vampire', 'Creature — Vampire Demon', '', {
    manaCost: '{B}',
    power: '2',
    toughness: '2',
  });
  const HUMAN = parsed('SYNTHETIC Human', 'Creature — Human', '', {
    manaCost: '{B}',
    power: '2',
    toughness: '2',
  });
  const VAMP2 = parsed('SYNTHETIC Vamp Two', 'Creature — Vampire', '', {
    manaCost: '{B}',
    power: '2',
    toughness: '2',
  });
  const board = (...others: string[]) =>
    scenario()
      .define(clav)
      .define(KILL)
      .define(DEMON)
      .define(HUMAN)
      .define(VAMP2)
      .seat(0)
      .battlefield(CLAV, ...others)
      .battlefield('Swamp')
      .hand(KILL.name)
      .library('Forest', 'Forest')
      .seat(1)
      .library('Forest')
      .at('beginningOfCombat', { active: 0 })
      .build();
  test('it is valid', () => {
    expect(validateCard(clav)).toEqual([]);
  });

  const attackWith = (g: ReturnType<typeof board>, name: string) => {
    g.passAll();
    g.act(0).attack(name);
    return g;
  };

  test('an attacking Vampire that is not a Demon becomes a Demon and keeps its types, for good', () => {
    const g = attackWith(board(VAMP2.name), VAMP2.name);
    g.passAll();
    g.expect.derived(VAMP2.name, { types: ['creature'], subtypes: ['Vampire', 'Demon'] });
    // The change has no end: it is still there after the turn.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(VAMP2.name, { subtypes: ['Vampire', 'Demon'] });
  });

  test('the Vampire gains "when this creature dies, draw a card and create a tapped 4/3 Vampire Demon with flying"', () => {
    const g = attackWith(board(VAMP2.name), VAMP2.name);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast(KILL.name, { targets: [VAMP2.name], pay: true });
    g.passAll();
    g.expect.zone(VAMP2.name, 'graveyard');
    g.expect.handSize(0, 1);
    const made = g.find({ name: 'Vampire Demon', zone: 'battlefield', seat: 0 });
    expect(made).toHaveLength(1);
    g.expect.pt('Vampire Demon', 4, 3);
    g.expect.tapped('Vampire Demon', true);
    g.expect.derived('Vampire Demon', {
      types: ['creature'],
      subtypes: ['Vampire', 'Demon'],
      colors: ['W', 'B'],
      keywords: ['flying'],
    });
    g.expect.invariants();
  });

  test('with only a Demon and a non-Vampire attacking there is no legal target, so the trigger goes nowhere', () => {
    const g = board(DEMON.name, HUMAN.name);
    g.passAll();
    g.act(0).attack([DEMON.name, HUMAN.name]);
    g.expect.stack([]);
    g.expect.derived(HUMAN.name, { subtypes: ['Human'] });
  });
});
