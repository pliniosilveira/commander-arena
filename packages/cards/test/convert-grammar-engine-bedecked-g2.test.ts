// Choose a kind of counter (issue 171, group G2): the REAL Oracle text of Aven Courier, Contractual Safeguard, Crystalline Giant, Agent's Toolkit and Slippery Bogbonder (the corpus's
// golden.jsonl, taken from the issue) goes through the grammar as a card with no override, is defined in an engine scenario and played through applyAction. Pins: CR 122.1 (kinds of
// counters), CR 608.2d (the controller chooses a kind of counter; "at random" is the seeded generator's pick), CR 122.5 (moving a counter), CR 614.1c and 122.6 (enters with counters).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const NAMES = [
  'Aven Courier',
  'Contractual Safeguard',
  'Crystalline Giant',
  "Agent's Toolkit",
  'Slippery Bogbonder',
];

describe('the five cards of group G2 read as supported and valid', () => {
  for (const name of NAMES) {
    test(name, () => {
      expect(validateCard(real(name))).toEqual([]);
    });
  }
});

describe('Aven Courier: "choose a counter on a permanent you control. Put a counter of that kind on target permanent you control if it doesn\'t have a counter of that kind on it"', () => {
  const courier = real('Aven Courier');

  const attacked = () => {
    const g = scenario()
      .define(courier)
      .seat(0)
      .battlefield(courier.name)
      .battlefield('Grizzly Bears', { counters: { shield: 1, '+1/+1': 1 } })
      .battlefield('Typhoid Rats', { counters: { shield: 1 } })
      .battlefield('Llanowar Elves')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([courier.name]);
    return g;
  };

  test('the kind is chosen from the counters the controller has (CR 122.1) and goes on the target that lacks it', () => {
    const g = attacked();
    g.act(0).chooseTargets('Llanowar Elves');
    g.passAll();
    g.expect.pending('chooseOption');
    g.act(0).chooseOption('shield');
    g.expect.counters('Llanowar Elves', { shield: 1 });
    g.expect.invariants();
  });

  test('a target that already has a counter of the kind gets none (CR 122.1)', () => {
    const g = attacked();
    g.act(0).chooseTargets('Typhoid Rats');
    g.passAll();
    g.act(0).chooseOption('shield');
    g.expect.counters('Typhoid Rats', { shield: 1 });
    g.expect.invariants();
  });
});

describe('Contractual Safeguard: "choose a kind of counter on a creature you control. Put a counter of that kind on each other creature you control."', () => {
  const safeguard = real('Contractual Safeguard');

  test('the creature the kind is chosen from is left out; every other creature gets one counter of it', () => {
    const g = scenario()
      .define(safeguard)
      .seat(0)
      .hand(safeguard.name)
      .battlefield('Plains', 'Plains', 'Plains')
      .battlefield('Grizzly Bears', { counters: { '+1/+1': 2, flying: 1 } })
      .battlefield('Typhoid Rats')
      .battlefield('Giant Spider')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(safeguard.name, { pay: true });
    g.passAll();
    // The addendum (cast during the main phase) puts a shield counter on a creature first.
    g.act(0).choosePermanents('Typhoid Rats');
    g.act(0).choosePermanents('Grizzly Bears');
    g.expect.pending('chooseOption');
    g.act(0).chooseOption('+1/+1');
    g.expect.counters('Grizzly Bears', { '+1/+1': 2, flying: 1 });
    g.expect.counters('Typhoid Rats', { shield: 1, '+1/+1': 1 });
    g.expect.counters('Giant Spider', { '+1/+1': 1 });
    g.expect.invariants();
  });
});

describe('Crystalline Giant: "choose a kind of counter at random that this creature doesn\'t have on it from among ..."', () => {
  const giant = real('Crystalline Giant');
  const TEN = [
    'flying',
    'first strike',
    'deathtouch',
    'hexproof',
    'lifelink',
    'menace',
    'reach',
    'trample',
    'vigilance',
    '+1/+1',
  ];

  const atCombat = (counters: Record<string, number>, seed: number) => {
    const g = scenario()
      .seed(seed)
      .define(giant)
      .seat(0)
      .battlefield(giant.name, { counters })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    return g;
  };

  test('it puts one counter of a listed kind, never one it has (CR 608.2d)', () => {
    const g = atCombat({ flying: 1 }, 7);
    const kinds = TEN.filter((k) => g.object(giant.name).counters[k] === 1);
    expect(kinds).toHaveLength(2);
    expect(kinds).toContain('flying');
  });

  test('with nine of the ten kinds the tenth is the one chosen, and with all ten nothing is put', () => {
    const nine = Object.fromEntries(TEN.filter((k) => k !== 'menace').map((k) => [k, 1]));
    atCombat(nine, 3).expect.counters(giant.name, { ...nine, menace: 1 });
    const all = Object.fromEntries(TEN.map((k) => [k, 1]));
    atCombat(all, 3).expect.counters(giant.name, all);
  });

  test('the same seed picks the same kind; the picks vary with the seed', () => {
    const pick = (seed: number) => {
      const g = atCombat({}, seed);
      return TEN.find((k) => g.object(giant.name).counters[k] === 1);
    };
    expect(pick(11)).toBe(pick(11));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(pick)).size).toBeGreaterThan(1);
  });
});

describe("Agent's Toolkit: enters with four counters; moves a counter onto a creature that enters", () => {
  const toolkit = real("Agent's Toolkit");

  test('it enters with a +1/+1, a flying, a deathtouch and a shield counter (CR 614.1c, 122.6)', () => {
    const g = scenario()
      .define(toolkit)
      .seat(0)
      .hand(toolkit.name)
      .battlefield('Forest', 'Island', 'Island')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(toolkit.name, { pay: true });
    g.passAll();
    g.expect.counters(toolkit.name, { '+1/+1': 1, flying: 1, deathtouch: 1, shield: 1 });
  });

  test('when a creature enters, the controller may move one counter (of the kind they choose) onto it (CR 122.5)', () => {
    const g = scenario()
      .define(toolkit)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield('Forest', 'Forest')
      .battlefield(toolkit.name, {
        counters: { '+1/+1': 1, flying: 1, deathtouch: 1, shield: 1 },
      })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.pending('chooseOption');
    g.act(0).chooseOption("flying counter on Agent's Toolkit (yours)");
    g.expect.counters('Grizzly Bears', { flying: 1 });
    g.expect.counters(toolkit.name, { '+1/+1': 1, deathtouch: 1, shield: 1 });
  });

  test('the controller may decline the move', () => {
    const g = scenario()
      .define(toolkit)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield('Forest', 'Forest')
      .battlefield(toolkit.name, { counters: { shield: 1 } })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.counters(toolkit.name, { shield: 1 });
    g.expect.counters('Grizzly Bears', {});
  });
});

describe('Slippery Bogbonder: "put a hexproof counter on target creature. Then move any number of counters from among creatures you control onto that creature."', () => {
  const bogbonder = real('Slippery Bogbonder');

  test('counters of any kind come off the other creatures, one at a time, and the controller stops when they like (CR 122.5)', () => {
    const g = scenario()
      .define(bogbonder)
      .seat(0)
      .hand(bogbonder.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .battlefield('Typhoid Rats', { counters: { '+1/+1': 2, shield: 1 } })
      .battlefield('Giant Spider', { counters: { flying: 1 } })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(bogbonder.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('Giant Spider');
    g.passAll();
    g.expect.counters('Giant Spider', { flying: 1, hexproof: 1 });
    g.expect.pending('chooseOption');
    g.act(0).chooseOption('shield counter on Typhoid Rats (yours)');
    g.act(0).chooseOption('Done');
    g.expect.counters('Giant Spider', { flying: 1, hexproof: 1, shield: 1 });
    g.expect.counters('Typhoid Rats', { '+1/+1': 2 });
    g.expect.invariants();
  });
});
