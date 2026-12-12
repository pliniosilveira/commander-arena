// Oko, Lorwyn Liege // Oko, Shadowmoor Scion (the Voltron Dinosaur deck, issue 947): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction. Pins: CR 611.2a (no duration stated: "This effect doesn't end."), CR 205.3m and 613.1d (all creature
// types, layer 4), CR 607.2d (the creature type the -6 chose is what its emblem reads), CR 114.4 and 114.5 (an emblem works for the rest of the game), CR 701.27 (transform),
// CR 606.3 (loyalty abilities). The SYNTHETIC lines are near misses of the real wording.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const oko = real('Oko, Lorwyn Liege');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const seen = (g: ReturnType<ReturnType<typeof scenario>['build']>, name: string) => {
  const o = g.view(0).battlefield.find((x) => x.name === name);
  if (o === undefined) throw new Error(`${name} is not on the battlefield`);
  return o;
};
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the card is supported and valid', () => {
  test('both faces', () => {
    expect(validateCard(oko)).toEqual([]);
    expect(oko.faces).toHaveLength(2);
  });

  test('"gains all creature types" with no duration lasts for good; another line is not read', () => {
    for (const text of [
      'Target creature gains all creature types and gets +1/+1 until end of turn.',
      'Target creature gets +1/+1 and gains all creature types.',
      'Creatures you control gain all creature types.',
      'Target creature gains all creature types and you draw a card.',
    ]) {
      expect(parseOnly(spellCard('SYNTHETIC Near Miss', text)).support.status, text).toBe(
        'unsupported',
      );
    }
    const spell = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lasting Types',
        manaCost: '{1}{U}',
        typeLine: 'Sorcery',
        oracleText: 'Target creature gains all creature types.',
      }),
    );
    expect(spell.support.status).toBe('supported');
    expect(JSON.stringify(spell.definition.faces[0]?.spell?.effect)).toContain('"permanent"');
  });
});

describe('+2: up to one target creature gains all creature types', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(oko)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(oko.name, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the creature has every creature type, and the change does not end with the turn', () => {
    const g = board();
    g.act(0).activate(oko.name, { ability: 1 });
    g.act(0).chooseTargets({ name: SPIDER, seat: 1 });
    g.passAll();
    g.expect.counters(oko.name, { loyalty: 5 });
    const types = () => seen(g, SPIDER).subtypes;
    expect(types()).toContain('Elf');
    expect(types()).toContain('Dinosaur');
    expect(types()).toContain('Spider');
    expect(seen(g, BEARS).subtypes).not.toContain('Elf');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(types()).toContain('Elf');
    g.expect.invariants();
  });

  test('up to one: it can be activated with no target', () => {
    const g = board();
    g.act(0).activate(oko.name, { ability: 1 });
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.counters(oko.name, { loyalty: 5 });
    expect(seen(g, BEARS).subtypes).not.toContain('Elf');
  });
});

describe('-6: choose a creature type, you get an emblem', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(oko)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(oko.name, { face: 1, counters: { loyalty: 7 } })
      .battlefield(BEARS, SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Raging Goblin')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('creatures you control of the chosen type get +3/+3 with vigilance and hexproof, for good', () => {
    const g = board();
    g.act(0).activate(oko.name, { ability: 3 });
    g.passAll();
    g.act(0).chooseOption('Bear');
    const bears = () => seen(g, BEARS);
    expect([bears().power, bears().toughness]).toEqual([5, 5]);
    expect(g.view(0).battlefield.find((o) => o.name === BEARS)?.keywords).toEqual(
      expect.arrayContaining(['vigilance', 'hexproof']),
    );
    g.expect.pt(SPIDER, 2, 4);
    g.expect.pt('Raging Goblin', 1, 1);
    // The emblem stays when Oko leaves, and it is still the type that was chosen.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect([bears().power, bears().toughness]).toEqual([5, 5]);
    g.expect.pt(SPIDER, 2, 4);
    g.expect.invariants();
  });
});

describe('at the beginning of your first main phase, you may pay {G}: transform', () => {
  const board = (lands: readonly string[]) =>
    scenario()
      .define(oko)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(oko.name, ...lands)
      .seat(1)
      .library(...LIBRARY)
      .at('upkeep', { active: 0 })
      .build();

  test('paying {G} turns the front face over to Oko, Shadowmoor Scion,', () => {
    const g = board(['Forest']);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    expect(g.object(oko.name).face).toBe(1);
    g.expect.invariants();
  });

  test('declining leaves it as it was', () => {
    const g = board(['Forest']);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).decline();
    expect(g.object(oko.name).face).toBe(0);
  });
});
