// The Obscura Operation deck (New Capenna Commander), group 2 (issue 174): the REAL Oracle text of each card (golden.jsonl) goes through the grammar as a card with no override and is
// played through applyAction with 3 seats.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
    expect(
      g.act(1).try.declareBlockers([{ blocker: GIANT.name, attacker: 'Grizzly Bears' }]).ok,
    ).toBe(true);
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
      .battlefield(
        WITCH_NAME,
        'Grizzly Bears',
        'Typhoid Rats',
        'Island',
        'Island',
        'Swamp',
        'Swamp',
      )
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

const TOO_DEEP = real('In Too Deep');
const TOO_DEEP_NAME = 'In Too Deep';
const CLUE = parsed('SYNTHETIC Odd Clue', 'Artifact — Clue', '{2}, Sacrifice ~: Draw a card.', {
  manaCost: '{0}',
});
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });

describe('In Too Deep (real Oracle text)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(TOO_DEEP.def)
      .define(GIANT)
      .define(CLUE)
      .define(TRINKET)
      .seat(0)
      .hand(TOO_DEEP_NAME)
      .battlefield('Island', 'Island', 'Grizzly Bears')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(GIANT.name, 'Island', 'Island', 'Island')
      .library(...LIBRARY)
      .seat(2)
      .battlefield(CLUE.name, TRINKET.name, 'Forest')
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const enchanted = () => {
    const g = build();
    g.act(0).cast(TOO_DEEP_NAME, { targets: [{ name: GIANT.name }], pay: true });
    g.passAll();
    return g;
  };

  test('is supported through the grammar with no unread text', () => {
    expect(TOO_DEEP.imported.support.unparsed).toEqual([]);
    expect(TOO_DEEP.imported.support.status).toBe('supported');
    expect(validateCard(TOO_DEEP.def)).toEqual([]);
  });

  test('can enchant a creature, a planeswalker or a Clue, and nothing else (CR 702.5a)', () => {
    const g = build();
    g.act(0).cast(TOO_DEEP_NAME);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected a target decision, got ${d?.kind}`);
    const legal = (d.specs[0]?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : t.kind));
    const ids = (name: string) => g.find({ name, zone: 'battlefield' }).map((o) => o.id);
    expect([...legal].sort()).toEqual(
      [...ids(GIANT.name), ...ids('Grizzly Bears'), ...ids(CLUE.name)].sort(),
    );
  });

  test('the enchanted creature is a colorless Clue artifact, no longer a creature, with no other abilities (CR 613.1d, 613.1e, 613.1f)', () => {
    const g = enchanted();
    g.expect.attached(TOO_DEEP_NAME, GIANT.name);
    g.expect.derived(GIANT.name, {
      types: ['artifact'],
      subtypes: ['Clue'],
      colors: [],
      keywords: [],
    });
  });

  test('its controller can pay {2} and sacrifice it to draw a card; the Aura goes to the graveyard', () => {
    const g = enchanted();
    const before = g.state.seats[1]?.hand.length ?? 0;
    g.pass();
    g.act(1).activate(GIANT.name, { pay: true });
    g.passAll();
    g.expect.zone(GIANT.name, 'graveyard');
    g.expect.zone(TOO_DEEP_NAME, 'graveyard');
    expect(g.state.seats[1]?.hand.length).toBe(before + 1);
    g.expect.invariants();
  });

  test('it is no creature any more: it cannot attack, as the same Giant without the Aura can', () => {
    const attackable = (g: ScenarioGame) => {
      g.advanceTo('precombatMain', { turn: 'next' });
      g.advanceTo('declareAttackers', { attack: false });
      expect(g.state.turn.activeSeat).toBe(1);
      return g.act(1).try.declareAttackers([{ attacker: GIANT.name, target: { player: 0 } }]).ok;
    };
    expect(attackable(build())).toBe(true);
    expect(attackable(enchanted())).toBe(false);
  });
});
