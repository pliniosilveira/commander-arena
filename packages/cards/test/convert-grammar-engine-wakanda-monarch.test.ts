// Wakanda Forever deck, group B (the monarch): M'Baku, Okoye, Queen Mother Ramonda, The Spear of Bashenga, Fight for the Throne and King Solomon's Frogs. REAL Oracle text from the golden
// corpus, read through the grammar only (no override) and played through applyAction in three-player games. CR 725.1 (the monarch), 508.1b (attacks a player), 603.2, 603.4, 603.7, 603.7c,
// 514.2 ("this turn" ends with the turn), 903.3 (a commander), 115.1 and 601.2c (a target for each opponent). Stand-in creatures are SYNTHETIC (invented stats).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 30 }, () => 'Island');
const SMALL = parsed('SYNTHETIC Small Raider', 'Creature — Human', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const BIG = parsed('SYNTHETIC Big Raider', 'Creature — Human', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const WALL = parsed('SYNTHETIC Stone Wall', 'Creature — Wall', '', {
  manaCost: '{2}',
  power: '0',
  toughness: '6',
});
const RICH = parsed('SYNTHETIC Rich Idol', 'Artifact', '', { manaCost: '{3}' });
const CHEAP = parsed('SYNTHETIC Cheap Idol', 'Artifact', '', { manaCost: '{2}' });

describe("M'Baku, Jabari Chieftain", () => {
  const MBAKU = real("M'Baku, Jabari Chieftain");
  const board = (monarch: number | null) =>
    scenario({ seats: 3 })
      .define(MBAKU)
      .define(SMALL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(MBAKU.name)
      .battlefield(SMALL.name, { label: 'raider' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, ...(monarch === null ? {} : { monarch }) })
      .build();

  test('a creature that attacks the monarch gets +1/+1 and trample; one that attacks another opponent gets nothing', () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'raider', target: { player: 1 } }]);
    g.passAll();
    g.expect.pt('raider', 3, 3);
    g.expect.derived('raider', { keywords: ['trample'] });
    g.expect.invariants();
    const other = board(1);
    other.advanceTo('declareAttackers', { attack: false });
    other.act(0).declareAttackers([{ attacker: 'raider', target: { player: 2 } }]);
    other.expect.stack([]);
    other.expect.pt('raider', 2, 2);
  });

  test('at the beginning of your end step, with no monarch, an opponent of your choice becomes the monarch', () => {
    const g = board(null);
    g.advanceTo('end');
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.monarch(2);
  });

  test('with a monarch already, the end step does nothing', () => {
    const g = board(1);
    g.advanceTo('end');
    g.expect.stack([]);
    g.expect.monarch(1);
  });
});

describe('Queen Mother Ramonda', () => {
  const RAMONDA = real('Queen Mother Ramonda');
  const board = (monarch: number | null) =>
    scenario({ seats: 3 })
      .define(RAMONDA)
      .define(SMALL)
      .define(BIG)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(RAMONDA.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SMALL.name, { label: 'small' })
      .battlefield(BIG.name, { label: 'big' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, ...(monarch === null ? {} : { monarch }) })
      .build();

  test('while you are the monarch, creatures with power 2 or less cannot attack you, but others can, and they can attack another player', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(1).try.declareAttackers([{ attacker: 'small', target: { player: 0 } }]).ok).toBe(
      false,
    );
    expect(g.act(1).try.declareAttackers([{ attacker: 'small', target: { player: 2 } }]).ok).toBe(
      true,
    );
  });

  test('a creature with power 3 can attack the monarch', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(1).try.declareAttackers([{ attacker: 'big', target: { player: 0 } }]).ok).toBe(
      true,
    );
  });

  test('when you are not the monarch, small creatures can attack you', () => {
    const g = board(2);
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(1).try.declareAttackers([{ attacker: 'small', target: { player: 0 } }]).ok).toBe(
      true,
    );
  });
});

describe('The Spear of Bashenga', () => {
  const SPEAR = real('The Spear of Bashenga');
  const board = (monarch: number | null) =>
    scenario({ seats: 3 })
      .define(SPEAR)
      .define(SMALL)
      .define(BIG)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SMALL.name, { label: 'bearer' })
      .battlefield(SPEAR.name, { label: 'spear', attachedTo: 'bearer' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BIG.name, { label: 'tapped', tapped: true })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BIG.name, { label: 'tapped2', tapped: true })
      .at('precombatMain', { active: 0, ...(monarch === null ? {} : { monarch }) })
      .build();

  test('the equipped creature that attacks the monarch destroys a tapped nonland permanent of that player only', () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bearer', target: { player: 1 } }]);
    g.passAll();
    g.expect.zone(BIG.name, 'graveyard', { seat: 1 });
    g.expect.zone(BIG.name, 'battlefield', { seat: 2 });
    g.expect.pt('bearer', 4, 4);
    g.expect.invariants();
  });

  test('attacking a player who is not the monarch does nothing', () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bearer', target: { player: 2 } }]);
    g.expect.stack([]);
  });
});

describe("King Solomon's Frogs", () => {
  const FROGS = real("King Solomon's Frogs");
  test('cast: one target permanent with mana value 3 or more for each opponent, each controller draws', () => {
    const g = scenario({ seats: 3 })
      .define(FROGS)
      .define(RICH)
      .define(CHEAP)
      .seat(0)
      .library(...LIBRARY)
      .hand(FROGS.name)
      .battlefield('Plains', { count: 4 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(RICH.name, { label: 'rich1' })
      .battlefield(CHEAP.name, { label: 'cheap1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(RICH.name, { label: 'rich2' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(FROGS.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('rich1', 'rich2');
    g.passAll();
    g.expect.zone(RICH.name, 'exile', { seat: 1 });
    g.expect.zone(RICH.name, 'exile', { seat: 2 });
    g.expect.zone(CHEAP.name, 'battlefield', { seat: 1 });
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
    g.expect.invariants();
  });
});

describe('Fight for the Throne', () => {
  const FIGHT = real('Fight for the Throne');
  const board = (commander: boolean) =>
    scenario({ seats: 3 })
      .define(FIGHT)
      .define(SMALL)
      .define(BIG)
      .define(WALL)
      .seat(0)
      .library(...LIBRARY)
      .hand(FIGHT.name)
      .battlefield('Forest', { count: 2 })
      .battlefield(BIG.name, { label: 'mine' })
      .battlefield(SMALL.name, { label: 'cmdr', commander })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SMALL.name, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(WALL.name, { label: 'big' })
      .at('precombatMain', { active: 0 })
      .build();

  test('the opponent creature dies and you control your commander: you become the monarch', () => {
    const g = board(true);
    g.act(0).cast(FIGHT.name, { pay: true, targets: ['mine', 'theirs'] });
    g.passAll();
    g.expect.zone(SMALL.name, 'graveyard', { seat: 1 });
    g.expect.monarch(0);
    g.expect.invariants();
  });

  test('without your commander on the battlefield nobody becomes the monarch', () => {
    const g = board(false);
    g.act(0).cast(FIGHT.name, { pay: true, targets: ['mine', 'theirs'] });
    g.passAll();
    g.expect.zone(SMALL.name, 'graveyard', { seat: 1 });
    g.expect.monarch(null);
  });

  test('the creature survives the fight: no monarch, and the delayed ability ends with the turn', () => {
    const g = board(true);
    g.act(0).cast(FIGHT.name, { pay: true, targets: ['mine', 'big'] });
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield', { seat: 2 });
    g.expect.monarch(null);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});

describe('Okoye, Mighty and Adored', () => {
  const OKOYE = real('Okoye, Mighty and Adored');
  const board = (monarch: number | null) =>
    scenario({ seats: 3 })
      .define(OKOYE)
      .define(SMALL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(OKOYE.name, { label: 'okoye' })
      .battlefield(SMALL.name, { label: 'raider' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('upkeep', { active: 0, ...(monarch === null ? {} : { monarch }) })
      .build();

  test('the counter goes on the chosen creature, which gains double strike and trample when it attacks the monarch', () => {
    const g = board(1);
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets('raider');
    g.passAll();
    g.expect.counters('raider', { '+1/+1': 1 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'raider', target: { player: 1 } }]);
    g.passAll();
    g.expect.derived('raider', { keywords: ['doubleStrike', 'trample'] });
    g.expect.invariants();
  });

  test('a creature that attacks a player who is not the monarch gets nothing, and neither does an unchosen one', () => {
    const g = board(1);
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets('raider');
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'raider', target: { player: 2 } },
      { attacker: 'okoye', target: { player: 1 } },
    ]);
    g.expect.stack([]);
  });
});

describe('the wordings stay exact', () => {
  test('"attacks a player" is not "attacks the monarch": the creature that attacks anyone is not read', () => {
    dropped(
      'Put a +1/+1 counter on target creature. Whenever that creature attacks a player this turn, it gains double strike until end of turn.',
      'instant',
    );
  });

  test('the test of the lead is read as any other condition: "if you control a Hero" reads, no test at all does not', () => {
    readAll(
      'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls. When the creature an opponent controls dies this turn, if you control a Hero, you become the monarch.',
      'instant',
    );
    dropped(
      'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls. When the creature an opponent controls dies this turn, you become the monarch.',
      'instant',
    );
  });

  test('the delayed dies names the creature of an opponent: a creature you control is not that slot', () => {
    dropped(
      'Put a +1/+1 counter on target creature you control. When the creature an opponent controls dies this turn, if you control your commander, you become the monarch.',
      'instant',
    );
  });

  test('the readable wordings read completely', () => {
    readAll(
      'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls. When the creature an opponent controls dies this turn, if you control your commander, you become the monarch.',
      'instant',
    );
  });
});
