// The Fantastic Four deck, group A: "At the beginning of combat on your turn, if you've cast a noncreature spell this turn, ..." (CR 603.4 intervening "if", 601.2i spells cast,
// 205.2a card types). The REAL Oracle text of The Thing (golden corpus) goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import { applyAction, type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('The Thing: four +1/+1 counters at the beginning of combat if you cast a noncreature spell', () => {
  const thing = real('The Thing');
  const board = () =>
    scenario()
      .define(thing)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BEARS)
      .battlefield(thing.name)
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(thing)).toEqual([]);
  });

  test('a noncreature spell cast this turn: four counters (CR 603.4, 601.2i)', () => {
    const g = board();
    g.act(0)
      .cast(BOLT, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.counters(thing.name, { '+1/+1': 4 });
    g.expect.invariants();
  });

  test('no spell cast: the trigger does not trigger', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    g.expect.counters(thing.name, {});
  });

  test('a creature spell is not a noncreature spell', () => {
    const g = board();
    g.act(0).cast(BEARS).pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.expect.counters(thing.name, {});
  });
});

describe('Flame On!: counters for the noncreature, nonland cards of your graveyard', () => {
  const flame = real('Flame On!');
  const build = (graveyard: readonly string[]) => {
    let b = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(flame.name);
    for (const name of graveyard) b = b.graveyard(name);
    return b
      .battlefield(BEARS, { label: 'bear' })
      .battlefield('Mountain', { count: 5 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .define(flame)
      .build();
  };

  test('counts cards that are neither creature nor land (CR 205.2a, 608.2c)', () => {
    const g = build([BOLT, BOLT, BEARS, 'Mountain']);
    g.act(0).cast(flame.name, { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.passAll();
    g.expect.counters('bear', { '+1/+1': 2 });
    g.expect.derived('bear', { keywords: ['flying'] });
    g.expect.invariants();
  });

  test('an empty graveyard puts no counters on it', () => {
    const g = build([BEARS, 'Mountain']);
    g.act(0).cast(flame.name, { targets: [{ name: BEARS, zone: 'battlefield' }], pay: true });
    g.passAll();
    g.expect.counters('bear', {});
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    "At the beginning of combat on your turn, if you've cast a noncreature spells this turn, draw a card.",
    "At the beginning of combat on your turn, if you've cast a noncreature spell this game, draw a card.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text, 'creature').text).toBe(text);
  });
});

describe('your fourth noncreature spell each turn (CR 601.2i, 603.2)', () => {
  const car = parsed(
    'SYNTHETIC Fourth Spell Car',
    'Legendary Artifact — Vehicle',
    'Whenever you cast your fourth noncreature spell each turn, you may sacrifice ~. If you do, create four 4/4 colorless Construct artifact creature tokens with flying and haste.',
    { manaCost: '{4}', colors: [] },
  );
  const board = () =>
    scenario()
      .define(car)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT, BOLT, BOLT, BEARS)
      .battlefield(car.name)
      .battlefield('Mountain', { count: 5 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('three noncreature spells and a creature spell do not trigger it', () => {
    const g = board();
    for (let i = 0; i < 3; i++) {
      g.act(0)
        .cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }] })
        .pay();
      g.passAll();
    }
    g.act(0).cast(BEARS).pay();
    g.passAll();
    g.expect.zone(car.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('the fourth noncreature spell triggers it, and the creature spell did not count', () => {
    const g = board();
    g.act(0).cast(BEARS).pay();
    g.passAll();
    for (let i = 0; i < 4; i++) {
      g.act(0)
        .cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }] })
        .pay();
      g.passAll();
      if (i < 3) g.expect.zone(car.name, 'battlefield', { seat: 0, count: 1 });
    }
    g.act(0).accept();
    g.expect.zone(car.name, 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });
});

describe('The Fantasticar: you may have it become an artifact creature when you cast a noncreature spell', () => {
  const car = real('The Fantasticar');
  const board = () =>
    scenario()
      .define(car)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BEARS)
      .battlefield(car.name, { label: 'car' })
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('a noncreature spell: it becomes a creature when you say yes (CR 603.5, 613.1d)', () => {
    const g = board();
    g.expect.derived('car', { types: ['artifact'] });
    g.act(0)
      .cast(BOLT, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.act(0).accept();
    g.expect.derived('car', { types: ['artifact', 'creature'] });
    g.expect.invariants();
  });

  test('a creature spell does not trigger it', () => {
    const g = board();
    g.act(0).cast(BEARS).pay();
    g.passAll();
    g.expect.derived('car', { types: ['artifact'] });
  });
});

describe("Lockjaw: a counter, then it and up to one other creature can't be blocked this turn", () => {
  const lockjaw = real('Lockjaw, Slobbering Teleporter');

  /** Whether seat 1 may declare `blocker` blocking `attacker` at the declare blockers decision (CR 509.1b). */
  const canBlock = (g: ScenarioGame, blocker: string, attacker: string): boolean =>
    applyAction(g.state, 1, {
      kind: 'declareBlockers',
      blocks: [{ blocker: g.id(blocker), attacker: g.id(attacker) }],
    }).ok;

  const board = (cast: boolean) =>
    scenario()
      .define(lockjaw)
      .seat(0)
      .library(...LIBRARY)
      .hand(...(cast ? [BOLT] : []))
      .battlefield(lockjaw.name, { label: 'jaw' })
      .battlefield(BEARS, { label: 'bear' })
      .battlefield(BEARS, { label: 'giant' })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'blocker' })
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(lockjaw)).toEqual([]);
  });

  test('after a noncreature spell: a counter on it, and it and the chosen creature cannot be blocked', () => {
    const g = board(true);
    g.act(0)
      .cast(BOLT, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.counters('jaw', { '+1/+1': 1 });
    g.act(0).chooseTargets('bear');
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['jaw', 'bear', 'giant'], { player: 1 });
    g.advanceTo('declareBlockers');
    expect(canBlock(g, 'blocker', 'jaw')).toBe(false);
    expect(canBlock(g, 'blocker', 'bear')).toBe(false);
    // The creature that was not chosen can still be blocked (CR 115.1: only the targets are affected).
    expect(canBlock(g, 'blocker', 'giant')).toBe(true);
    g.expect.invariants();
  });

  test('no noncreature spell cast: no counter and no restriction', () => {
    const g = board(false);
    g.advanceTo('beginningOfCombat');
    g.expect.counters('jaw', {});
  });
});

describe('Namor: other attackers of a player with more life than you get +2/+0 (3 seats)', () => {
  const namor = real('Namor, Atlantean King');

  const board = () =>
    scenario({ seats: 3 })
      .define(namor)
      .seat(0)
      .life(30)
      .library(...LIBRARY)
      .battlefield(namor.name, { label: 'namor' })
      .battlefield(BEARS, { label: 'withNamor' })
      .battlefield(BEARS, { label: 'elsewhere' })
      .seat(1)
      .life(40)
      .library(...LIBRARY)
      .seat(2)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('Namor attacks the player with more life: only the creatures attacking that player get +2/+0 (CR 508.6, 611.2c)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'namor', target: { player: 1 } },
      { attacker: 'withNamor', target: { player: 1 } },
      { attacker: 'elsewhere', target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.pt('withNamor', 4, 2);
    g.expect.pt('elsewhere', 2, 2);
    g.expect.pt('namor', 2, 2);
    g.expect.invariants();
  });

  test('Namor attacks a player with less life than you: nothing happens', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'namor', target: { player: 2 } },
      { attacker: 'withNamor', target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.pt('withNamor', 2, 2);
  });
});

describe('Ultimate Nullification: exile all creatures and graveyards, then it goes to the bottom of its owner library', () => {
  const nullify = real('Ultimate Nullification');
  const namor = real('Namor, Atlantean King');

  const board = () =>
    scenario({ seats: 3 })
      .define(nullify)
      .define(namor)
      .seat(0)
      .library('Island', 'Island', 'Forest')
      .hand(nullify.name)
      .battlefield(namor.name, { label: 'legend' })
      .battlefield(BEARS, { label: 'mine' })
      .battlefield('Plains', { count: 5 })
      .graveyard(BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs' })
      .graveyard(BOLT)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'third' })
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(nullify)).toEqual([]);
  });

  test('every creature of every player and every graveyard is exiled (CR 701.13, 404.1)', () => {
    const g = board();
    g.act(0).cast(nullify.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { count: 0 });
    g.expect.zone(namor.name, 'battlefield', { count: 0 });
    g.expect.zone(BEARS, 'exile', { count: 4 });
    g.expect.zone(BOLT, 'graveyard', { count: 0 });
    // The sacrificed legendary creature went to the graveyard as a cost and was exiled with the graveyards.
    g.expect.zone(namor.name, 'exile', { count: 1 });
    g.expect.invariants();
  });

  test('the spell is put on the bottom of its owner library, not into the graveyard (CR 608.2n, 401.7)', () => {
    const g = board();
    g.act(0).cast(nullify.name, { pay: true });
    g.passAll();
    g.expect.zone(nullify.name, 'library', { seat: 0, count: 1 });
    g.expect.zone(nullify.name, 'graveyard', { count: 0 });
    g.expect.librarySize(0, 4);
    // The last card of the library is the bottom (CR 401.4): the spell, below the three cards that were there.
    const library = g.state.seats[0]?.library ?? [];
    expect(library.at(-1)).toBe(g.id(nullify.name));
  });
});
