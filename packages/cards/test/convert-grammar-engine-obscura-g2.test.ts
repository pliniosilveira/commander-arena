// The Obscura Operation deck (New Capenna Commander), group 2 (issue 174): the REAL Oracle text of each card (golden.jsonl) goes through the grammar as a card with no override and is
// played through applyAction with 3 seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  return { imported, def: imported.definition as CardDefinition };
};
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const FACETAKER = real('Cephalid Facetaker');
const FACETAKER_NAME = 'Cephalid Facetaker';
const GIANT = parsed('SYNTHETIC Rival Giant', 'Creature — Giant', 'Trample', {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '5',
  toughness: '5',
});

describe('Cephalid Facetaker (real Oracle text)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(FACETAKER.def)
      .define(GIANT)
      .seat(0)
      .battlefield(FACETAKER_NAME)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(GIANT.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('is supported through the grammar with no unread text', () => {
    expect(FACETAKER.imported.support.unparsed).toEqual([]);
    expect(FACETAKER.imported.support.status).toBe('supported');
  });

  const copied = () => {
    const g = build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    return g;
  };

  test('you may have it become a copy of the target: the copiable values of the Giant (CR 707.2) with the size 1/4 (CR 707.9d)', () => {
    const g = copied();
    g.expect.derived(FACETAKER_NAME, {
      types: ['creature'],
      subtypes: ['Giant'],
      keywords: ['trample'],
    });
    g.expect.pt(FACETAKER_NAME, 1, 4);
    g.expect.invariants();
  });

  test("the quoted ability is one of the copy's: it can't be blocked (CR 509.1b), another attacker can", () => {
    const g = scenario({ seats: 3 })
      .define(FACETAKER.def)
      .define(GIANT)
      .seat(0)
      .battlefield(FACETAKER_NAME, 'Grizzly Bears')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(GIANT.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets({ name: GIANT.name });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([FACETAKER_NAME, 'Grizzly Bears'], { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    expect(g.state.pending?.kind).toBe('declareBlockers');
    expect(
      g.act(1).try.declareBlockers([{ blocker: GIANT.name, attacker: FACETAKER_NAME }]).ok,
    ).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: GIANT.name, attacker: 'Grizzly Bears' }]).ok).toBe(
      true,
    );
  });

  test('declining leaves it as it was: an Octopus Rogue 1/4', () => {
    const g = build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.derived(FACETAKER_NAME, { subtypes: ['Octopus', 'Rogue'], keywords: [] });
    g.expect.pt(FACETAKER_NAME, 1, 4);
  });

  test('until end of turn: it is the Octopus again in the next turn', () => {
    const g = copied();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(FACETAKER_NAME, { subtypes: ['Octopus', 'Rogue'], keywords: [] });
  });

  test("it can't copy itself (another target creature): with no other creature there is no target", () => {
    const g = scenario({ seats: 3 })
      .define(FACETAKER.def)
      .seat(0)
      .battlefield(FACETAKER_NAME)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.derived(FACETAKER_NAME, { subtypes: ['Octopus', 'Rogue'] });
  });
});

const WITCH = real('Inkfathom Witch');
const WITCH_NAME = 'Inkfathom Witch';

describe('Inkfathom Witch (real Oracle text)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(WITCH.def)
      .define(GIANT)
      .seat(0)
      .battlefield(WITCH_NAME, 'Grizzly Bears', 'Typhoid Rats', 'Island', 'Island', 'Swamp', 'Swamp')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(GIANT.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const afterBlocks = (): ScenarioGame => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['Grizzly Bears', 'Typhoid Rats'], { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: GIANT.name, attacker: 'Grizzly Bears' }]);
    return g;
  };

  test('is supported through the grammar with no unread text', () => {
    expect(WITCH.imported.support.unparsed).toEqual([]);
    expect(WITCH.imported.support.status).toBe('supported');
  });

  test('after blockers: each unblocked attacker is 4/1, a blocked one and a blocker are not (CR 509.1h, 613.4b)', () => {
    const g = afterBlocks();
    g.act(0).activate(WITCH_NAME, { pay: true });
    g.passAll();
    g.expect.pt('Typhoid Rats', 4, 1);
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.pt(GIANT.name, 5, 5);
    g.expect.pt(WITCH_NAME, 1, 1);
    g.expect.invariants();
  });

  test('the unblocked creature deals 4 combat damage to the player it attacks', () => {
    const g = afterBlocks();
    g.act(0).activate(WITCH_NAME, { pay: true });
    g.passAll();
    g.advanceTo('endOfCombat');
    expect(g.state.seats[1]?.life).toBe(40 - 4);
  });

  test('before blockers are declared no attacker is unblocked: nothing changes', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['Grizzly Bears', 'Typhoid Rats'], { player: 1 });
    g.act(0).activate(WITCH_NAME, { pay: true });
    g.passAll();
    g.expect.pt('Typhoid Rats', 1, 1);
    g.expect.pt('Grizzly Bears', 2, 2);
  });

  test('until end of turn: the next turn it is 1/1 again', () => {
    const g = afterBlocks();
    g.act(0).activate(WITCH_NAME, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt('Typhoid Rats', 1, 1);
  });
});

const THIEF = real('Identity Thief');
const THIEF_NAME = 'Identity Thief';

describe('Identity Thief (real Oracle text)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(THIEF.def)
      .define(GIANT)
      .seat(0)
      .battlefield(THIEF_NAME)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(GIANT.name)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const attack = (accept: boolean): ScenarioGame => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(THIEF_NAME, { player: 2 });
    g.passAll();
    if (accept) g.act(0).accept();
    else g.act(0).decline();
    g.passAll();
    return g;
  };

  test('is supported through the grammar with no unread text', () => {
    expect(THIEF.imported.support.unparsed).toEqual([]);
    expect(THIEF.imported.support.status).toBe('supported');
  });

  test('exiles the creature and becomes a copy of it until end of turn (CR 707.2, 608.2h)', () => {
    const g = attack(true);
    g.expect.zone(GIANT.name, 'exile');
    g.expect.derived(THIEF_NAME, { subtypes: ['Giant'], keywords: ['trample'] });
    g.expect.pt(THIEF_NAME, 5, 5);
    g.expect.invariants();
  });

  test("the exiled card returns at the beginning of the next end step under its owner's control, and the Thief is itself again", () => {
    const g = attack(true);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(GIANT.name, 'battlefield', { seat: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(THIEF_NAME, { subtypes: ['Shapeshifter'], keywords: [] });
  });

  test('the copy deals combat damage as the copy: 5 to the defending player', () => {
    const g = attack(true);
    g.advanceTo('endOfCombat');
    expect(g.state.seats[2]?.life).toBe(40 - 5);
  });

  test('declining: nothing is exiled, nothing returns, it stays what it was', () => {
    const g = attack(false);
    g.expect.zone(GIANT.name, 'battlefield', { seat: 1 });
    g.expect.derived(THIEF_NAME, { subtypes: ['Shapeshifter'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(GIANT.name, 'battlefield', { seat: 1 });
    expect(g.find({ name: GIANT.name })).toHaveLength(1);
  });
});
