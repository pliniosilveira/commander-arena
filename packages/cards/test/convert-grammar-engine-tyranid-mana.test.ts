// Four mana-related cards of the Tyranid Swarm deck (Biophagus, Haruspex, Nexos, Magus Lucea Kane), read by the grammar and run by the engine. The first block parses the REAL
// Oracle text of each card from the golden corpus, whole; the rest run the real lines on SYNTHETIC cards through `applyAction` with the scenario DSL (names start with "SYNTHETIC").
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const LIB = Array.from({ length: 12 }, () => 'Plains');
const counters = (g: ScenarioGame, label: string) =>
  g.state.objects[g.id(label)]?.counters['+1/+1'] ?? 0;

describe('the real cards, whole', () => {
  test.each(['Biophagus', 'Nexos', 'Haruspex', 'Magus Lucea Kane'])('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

// ---- Biophagus: "If this mana is spent to cast a creature spell, that creature enters with an additional +1/+1 counter on it." (CR 106.6, 122.6)

const BIO = parsed(
  'SYNTHETIC Parsed Biophagus',
  'Creature',
  '{T}: Add one mana of any color. If this mana is spent to cast a creature spell, that creature enters with an additional +1/+1 counter on it.',
  { manaCost: '{1}{G}', colors: ['G'], power: '1', toughness: '3' },
);

describe('mana that gives the creature it casts a counter', () => {
  const start = () =>
    scenario()
      .seat(0)
      .define(BIO)
      .battlefield(BIO.name, { label: 'bio' })
      .hand('Isamaru, Hound of Konda', { label: 'dog' })
      .battlefield('Plains', { count: 2 })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature cast with the mana enters with one more +1/+1 counter', () => {
    const g = start();
    g.act(0).tapForMana(BIO.name, { color: 'W' });
    g.act(0).cast('dog');
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone('Isamaru, Hound of Konda', 'battlefield', { seat: 0 });
    expect(counters(g, 'dog')).toBe(1);
    g.expect.invariants();
  });

  test('a creature paid with other mana enters without a counter', () => {
    const g = start();
    g.act(0).tapForMana('Plains[0]');
    g.act(0).cast('dog');
    g.act(0).payAuto();
    g.passAll();
    expect(counters(g, 'dog')).toBe(0);
  });
});

// ---- Nexos: "Basic lands you control have \"{T}: Add {C}{C}. Spend this mana only on costs that contain {X}.\"" (CR 106.6, 107.3, 613.1f)

const NEXOS = parsed(
  'SYNTHETIC Parsed Nexos',
  'Creature',
  'Basic lands you control have "{T}: Add {C}{C}. Spend this mana only on costs that contain {X}."',
  { manaCost: '{2}{R}', colors: ['R'], power: '1', toughness: '1' },
);
const XSPELL = parsed('SYNTHETIC Parsed X Gain', 'Sorcery', 'You gain X life.', {
  manaCost: '{X}',
});
const WASTES = parsed('SYNTHETIC Parsed Wastes', 'Land', '{T}: Add {C}.');
const PLAIN = parsed('SYNTHETIC Parsed Plain Gain', 'Sorcery', 'You gain 2 life.', {
  manaCost: '{2}',
});

describe('basic lands that make mana for costs with {X}', () => {
  const start = () =>
    scenario()
      .seat(0)
      .define(NEXOS)
      .define(XSPELL)
      .define(PLAIN)
      .battlefield(NEXOS.name)
      .battlefield('Forest', { label: 'forest' })
      .battlefield('Command Tower', { label: 'wastes' })
      .hand(XSPELL.name, { label: 'x' })
      .hand(PLAIN.name, { label: 'plain' })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('a basic land taps for {C}{C} that pays for X', () => {
    const g = start();
    g.act(0).tapForMana('forest', { ability: 1 });
    g.expect.pool(0, 'CC');
    g.act(0).cast('x', { x: 2 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(42);
    g.expect.invariants();
  });

  test('the mana cannot pay for a cost without {X}', () => {
    const g = start();
    g.act(0).tapForMana('forest', { ability: 1 });
    expect(() => {
      g.act(0).cast('plain');
      g.act(0).payAuto();
    }).toThrow();
  });

  test('a nonbasic land gets no such ability', () => {
    const g = scenario()
      .seat(0)
      .define(NEXOS)
      .define(WASTES)
      .battlefield(NEXOS.name)
      .battlefield(WASTES.name, { label: 'wastes' })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana('wastes');
    g.expect.pool(0, 'C');
  });
});

// ---- Haruspex: "{T}, Remove X +1/+1 counters from ~: Add X mana of any one color." (CR 106.1b, 107.3, 122.1, 605.3b)

const HARUSPEX = parsed(
  'SYNTHETIC Parsed Haruspex',
  'Creature — Mutant',
  '{T}, Remove X +1/+1 counters from ~: Add X mana of any one color.',
  { manaCost: '{1}{G}', colors: ['G'], power: '1', toughness: '1' },
);

describe('removing X counters for X mana of one color', () => {
  const start = (counters: number) =>
    scenario()
      .seat(0)
      .define(HARUSPEX)
      .battlefield(HARUSPEX.name, { counters: { '+1/+1': counters } })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('X counters come off and X mana of the named color is added, and it taps', () => {
    const g = start(3);
    g.act(0).tapForMana(HARUSPEX.name, { combination: 'RR', removed: 2 });
    g.expect.counters(HARUSPEX.name, { '+1/+1': 1 });
    g.expect.pool(0, 'RR');
    g.expect.invariants();
  });

  test('mana of two colors, colorless mana and a number that is not the counters removed are refused', () => {
    const g = start(3);
    expect(g.act(0).try.tapForMana(HARUSPEX.name, { combination: 'RG', removed: 2 }).ok).toBe(
      false,
    );
    expect(g.act(0).try.tapForMana(HARUSPEX.name, { combination: 'CC', removed: 2 }).ok).toBe(
      false,
    );
    expect(g.act(0).try.tapForMana(HARUSPEX.name, { combination: 'RRR', removed: 2 }).ok).toBe(
      false,
    );
    g.expect.counters(HARUSPEX.name, { '+1/+1': 3 });
  });

  test('oneColor is valid alone and refused beside a list of colors', () => {
    const face = HARUSPEX.faces[0];
    if (face === undefined) throw new Error('no face');
    const withProduction = (production: unknown) =>
      validateCard({
        ...HARUSPEX,
        faces: [
          {
            ...face,
            abilities: face.abilities.map((a) => (a.kind === 'mana' ? { ...a, production } : a)),
          },
        ],
      } as never);
    const base = { kind: 'anyCombinationRemoved', counter: '+1/+1' };
    expect(withProduction({ ...base, oneColor: true })).toEqual([]);
    expect(withProduction({ ...base, oneColor: true, colors: ['B', 'R'] }).length).toBeGreaterThan(
      0,
    );
    expect(withProduction({ ...base, oneColor: false }).length).toBeGreaterThan(0);
  });

  test('more counters than it has are refused', () => {
    const g = start(1);
    expect(g.act(0).try.tapForMana(HARUSPEX.name, { combination: 'GG', removed: 2 }).ok).toBe(
      false,
    );
  });
});

// ---- Magus Lucea Kane: the delayed copy of the next spell or ability with {X} in its cost (CR 603.7, 603.7b, 107.3, 707.10)

const KANE = parsed(
  'SYNTHETIC Parsed Kane',
  'Legendary Creature — Human Wizard',
  '{T}: Add {C}{C}. When you next cast a spell with {X} in its mana cost or activate an ability with {X} in its activation cost this turn, copy that spell or ability. You may choose new targets for the copy.',
  { manaCost: '{2}{G}', colors: ['G'], power: '1', toughness: '3' },
);
const XRING = parsed('SYNTHETIC Parsed X Ring', 'Artifact', '{X}: You gain X life.', {
  manaCost: '{1}',
});

const FLAT_RING = parsed('SYNTHETIC Parsed Flat Ring', 'Artifact', '{1}: You gain 1 life.', {
  manaCost: '{1}',
});

describe('copying the next spell or ability with {X} in its cost', () => {
  const start = () =>
    scenario()
      .seat(0)
      .define(KANE)
      .define(XSPELL)
      .define(PLAIN)
      .define(XRING)
      .define(FLAT_RING)
      .battlefield(FLAT_RING.name, { label: 'flat' })
      .battlefield(KANE.name, { label: 'kane' })
      .battlefield(XRING.name, { label: 'ring' })
      .battlefield('Plains', { count: 6 })
      .hand(XSPELL.name, { label: 'x' })
      .hand(XSPELL.name, { label: 'x2' })
      .hand(PLAIN.name, { label: 'plain' })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('the mana ability does not use the stack and adds {C}{C}', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.expect.pool(0, 'CC');
    expect(g.state.stack.length).toBe(0);
  });

  test('the next spell with {X} is copied: the copy resolves too', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.act(0).cast('x', { x: 2 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(44);
  });

  test('a spell without {X} is not copied and does not use the trigger up', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.act(0).cast('plain');
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(42);
    g.act(0).cast('x', { x: 1 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(44);
  });

  test('it triggers once: the second spell with {X} is not copied', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.act(0).cast('x', { x: 1 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(42);
    g.act(0).cast('x2', { x: 1 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(43);
  });

  test('an activated ability with {X} in its cost is copied too', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.act(0).activate('ring', { x: 3, pay: true });
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(46);
  });

  test('an ability without {X} is not copied and does not use the trigger up', () => {
    const g = start();
    g.act(0).tapForMana('kane');
    g.act(0).activate('flat', { pay: true });
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(41);
    g.act(0).cast('x', { x: 1 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(43);
  });

  test('without Kane having made mana, nothing is copied', () => {
    const g = start();
    g.act(0).cast('x', { x: 2 });
    g.act(0).payAuto();
    g.passAll();
    expect(g.view(0).seats[0]?.life).toBe(42);
  });
});
