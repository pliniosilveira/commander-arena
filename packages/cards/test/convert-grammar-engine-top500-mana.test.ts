// Mana cards of the top-500 list (Mox Amber, Cabal Ritual, Mistrise Village, Delighted Halfling, Cavern of Souls, Three Tree City, Chrome Mox): the REAL Oracle text from the golden corpus
// is imported through the grammar only and run through `applyAction` with the scenario DSL. Pins: CR 106.1b (colors of mana), CR 106.6 (restricted mana), CR 101.2 and 701.6a ("can't be
// countered"), CR 205.4a (legendary), CR 205.3m and 607.2d (the chosen creature type), CR 607.2a (linked exile), CR 608.2c and 614.1a ("instead").
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
};

const FILLER = Array.from({ length: 20 }, () => 'Plains');

const MOX_AMBER = real('Mox Amber');
const CABAL = real('Cabal Ritual');
const MISTRISE = real('Mistrise Village');
const HALFLING = real('Delighted Halfling');
const CAVERN = real('Cavern of Souls');
const TREE_CITY = real('Three Tree City');
const CHROME_MOX = real('Chrome Mox');

const LEGEND = parsed('SYNTHETIC T5 Legend', 'Legendary Creature — Human', '', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});
const WALKER = parsed('SYNTHETIC T5 Walker', 'Legendary Planeswalker — Test', '', {
  manaCost: '{2}{U}',
  colors: ['U'],
  loyalty: '3',
});
const WBEAR = parsed('SYNTHETIC T5 White Bear', 'Creature — Bear', '', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});
const RBEAR = parsed('SYNTHETIC T5 Red Bear', 'Creature — Bear', '', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const RELF = parsed('SYNTHETIC T5 Red Elf', 'Creature — Elf', '', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const RLEGEND = parsed('SYNTHETIC T5 Red Legend', 'Legendary Creature — Human', '', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const RSORCERY = parsed('SYNTHETIC T5 Red Burst', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{R}',
  colors: ['R'],
});
const COUNTER = parsed('SYNTHETIC T5 Counterspell', 'Instant', 'Counter target spell.', {
  manaCost: '{U}{U}',
  colors: ['U'],
});

describe('Mox Amber: one mana of a color among your legendary creatures and planeswalkers', () => {
  const build = (battlefield: string[]) =>
    scenario()
      .define(MOX_AMBER)
      .define(LEGEND)
      .define(WALKER)
      .define(WBEAR)
      .seat(0)
      .hand(WBEAR.name)
      .battlefield(MOX_AMBER.name, ...battlefield)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('a white legendary creature gives white mana, which pays a white spell', () => {
    const g = build([LEGEND.name]);
    g.act(0).cast(WBEAR.name, { pay: true });
    g.passAll();
    g.expect.zone(WBEAR.name, 'battlefield');
  });

  test('a blue legendary planeswalker gives blue mana, not white', () => {
    const g = build([WALKER.name]);
    expect(() => g.act(0).cast(WBEAR.name, { pay: true })).toThrow();
  });

  test('with no legendary creature or planeswalker it makes nothing', () => {
    const g = build([WBEAR.name]);
    expect(() => g.act(0).cast(WBEAR.name, { pay: true })).toThrow();
  });
});

describe('Cabal Ritual: three black mana, five with threshold', () => {
  const run = (graveyard: number) => {
    const g = scenario()
      .define(CABAL)
      .seat(0)
      .hand(CABAL.name)
      .graveyard(...Array.from({ length: graveyard }, () => 'Plains'))
      .battlefield('Swamp', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(CABAL.name, { pay: true });
    g.passAll();
    return g.state.seats[0]?.manaPool.filter((m) => m.color === 'B').length ?? -1;
  };

  test('with fewer than seven cards in the graveyard it adds {B}{B}{B}', () => {
    expect(run(6)).toBe(3);
  });

  test('with seven cards in the graveyard it adds {B}{B}{B}{B}{B} instead', () => {
    expect(run(7)).toBe(5);
  });
});

describe("Mistrise Village: the next spell you cast this turn can't be countered", () => {
  const build = () =>
    scenario()
      .define(MISTRISE)
      .define(RSORCERY)
      .define(COUNTER)
      .seat(0)
      .hand(RSORCERY.name)
      .battlefield(MISTRISE.name, 'Mountain', 'Island')
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the spell is not countered after the ability resolved', () => {
    const g = build();
    g.act(0).activate(MISTRISE.name, { ability: 2, pay: true });
    g.passAll();
    g.act(0).cast(RSORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RSORCERY.name] });
    g.passAll();
    // The counterspell resolved and did nothing: the sorcery resolved and its controller gained life.
    g.expect.life(0, 41);
  });

  test('without the ability the spell is countered', () => {
    const g = build();
    g.act(0).cast(RSORCERY.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RSORCERY.name] });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone(RSORCERY.name, 'graveyard');
  });
});

describe("Delighted Halfling: mana for legendary spells, which can't be countered", () => {
  const build = (hand: string[]) =>
    scenario()
      .define(HALFLING)
      .define(RLEGEND)
      .define(RBEAR)
      .define(COUNTER)
      .seat(0)
      .hand(...hand)
      .battlefield(HALFLING.name)
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('its any-color mana pays a legendary spell, and the spell is not countered', () => {
    const g = build([RLEGEND.name]);
    g.act(0).cast(RLEGEND.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RLEGEND.name] });
    g.passAll();
    g.expect.zone(RLEGEND.name, 'battlefield');
  });

  test('its any-color mana does not pay a spell that is not legendary', () => {
    const g = build([RBEAR.name]);
    expect(() => g.act(0).cast(RBEAR.name, { pay: true })).toThrow();
  });

  test('a legendary spell paid with other mana can be countered', () => {
    const g = scenario()
      .define(RLEGEND)
      .define(COUNTER)
      .seat(0)
      .hand(RLEGEND.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(RLEGEND.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RLEGEND.name] });
    g.passAll();
    g.expect.zone(RLEGEND.name, 'graveyard');
  });
});

describe("Cavern of Souls: mana for creature spells of the chosen type, which can't be countered", () => {
  const build = (hand: string[]) =>
    scenario()
      .define(CAVERN)
      .define(RBEAR)
      .define(RELF)
      .define(COUNTER)
      .seat(0)
      .hand(CAVERN.name, ...hand)
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test("after Bear is chosen, its colored mana pays a Bear spell that can't be countered", () => {
    const g = build([RBEAR.name]);
    g.act(0).playLand(CAVERN.name);
    g.act(0).chooseOption('Bear');
    g.act(0).cast(RBEAR.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [RBEAR.name] });
    g.passAll();
    g.expect.zone(RBEAR.name, 'battlefield');
  });

  test('it does not pay a creature spell of another type', () => {
    const g = build([RELF.name]);
    g.act(0).playLand(CAVERN.name);
    g.act(0).chooseOption('Bear');
    expect(() => g.act(0).cast(RELF.name, { pay: true })).toThrow();
  });
});

describe('Three Tree City: mana of a chosen color for each creature of the chosen type', () => {
  test('{2}, {T}: choose a color, add that many mana of it', () => {
    const g = scenario()
      .define(TREE_CITY)
      .define(RBEAR)
      .define(RELF)
      .seat(0)
      .hand(TREE_CITY.name)
      .battlefield(RBEAR.name, { count: 3 })
      .battlefield(RELF.name)
      .battlefield('Plains', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).playLand(TREE_CITY.name);
    g.act(0).chooseOption('Bear');
    g.act(0).tapForMana('Plains[0]');
    g.act(0).tapForMana('Plains[1]');
    g.act(0).tapForMana(TREE_CITY.name, { ability: 2, color: 'R' });
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'R').length).toBe(3);
  });
});

describe('Chrome Mox: imprint a nonartifact, nonland card, then mana of its colors', () => {
  const ARTIFACT = parsed('SYNTHETIC T5 Trinket', 'Artifact', '', { manaCost: '{1}' });
  const build = () =>
    scenario()
      .define(CHROME_MOX)
      .define(RBEAR)
      .define(ARTIFACT)
      .seat(0)
      .hand(CHROME_MOX.name, RBEAR.name, ARTIFACT.name, 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test("it exiles the chosen card and then taps for that card's color", () => {
    const g = build();
    g.act(0).cast(CHROME_MOX.name, { pay: true });
    g.passAll();
    // Only the nonartifact, nonland card of the hand is legal, so accepting exiles it.
    g.act(0).accept();
    g.passAll();
    g.expect.zone(RBEAR.name, 'exile');
    g.act(0).tapForMana(CHROME_MOX.name, { color: 'R' });
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'R').length).toBe(1);
  });

  test('declining leaves it with no color to make', () => {
    const g = build();
    g.act(0).cast(CHROME_MOX.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(() => g.act(0).tapForMana(CHROME_MOX.name, { color: 'R' })).toThrow();
  });
});
