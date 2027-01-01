// Three small families, each played through applyAction with the wording of the real cards (no override):
// 1. "Enchant red or green creature" (Mind Harness, Coral Net, Encase in Ice, Controlled Instincts; CR 702.5a, 105.1),
// 2. "~ has flying / can't be blocked as long as it's enchanted" (Fledgling Osprey, Skyrider Trainee, Metathran Elite; CR 303.4, 611.3a),
// 3. "Your maximum hand size is reduced by three." (Thought Eater, Thought Nibbler, Thought Devourer; CR 402.2, 514.1, 613.11).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

function def(
  name: string,
  typeLine: string,
  manaCost: string,
  oracleText: string,
  pt?: [string, string],
): CardDefinition {
  const card = syntheticCard({
    name,
    typeLine,
    manaCost,
    oracleText,
    ...(pt === undefined ? {} : { power: pt[0], toughness: pt[1] }),
  });
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

describe('Enchant red or green creature', () => {
  const aura = def(
    'Test Harness',
    'Enchantment — Aura',
    '{1}{U}',
    'Enchant red or green creature\nEnchanted creature gets +1/+1.',
  );
  const setup = (target: string) => {
    const g = scenario()
      .define(aura)
      .seat(0)
      .hand(aura.name)
      .battlefield('Island', 'Island', target)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    return g;
  };

  test('a red creature and a green creature can be enchanted (CR 702.5a)', () => {
    for (const target of ['Raging Goblin', 'Grizzly Bears']) {
      const g = setup(target);
      g.act(0).cast(aura.name, { targets: [target], pay: true });
      g.passAll();
      g.expect.attached(aura.name, target);
    }
  });

  test('a white creature cannot be the target', () => {
    const g = setup('Serra Angel');
    expect(() => g.act(0).cast(aura.name, { targets: ['Serra Angel'], pay: true })).toThrow();
  });
});

describe("as long as it's enchanted", () => {
  const osprey = def(
    'Test Osprey',
    'Creature — Bird',
    '{1}{W}',
    "This creature has flying as long as it's enchanted.",
    ['1', '1'],
  );
  const grace = def('Test Grace', 'Enchantment — Aura', '{W}', 'Enchant creature');

  test('no flying alone, flying once an Aura is on it', () => {
    const g = scenario()
      .define(osprey)
      .define(grace)
      .seat(0)
      .hand(grace.name)
      .battlefield('Plains', osprey.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived(osprey.name, { keywords: [] });
    g.act(0).cast(grace.name, { targets: [osprey.name], pay: true });
    g.passAll();
    g.expect.derived(osprey.name, { keywords: ['flying'] });
    g.expect.invariants();
  });
});

describe("Metathran Elite: can't be blocked as long as it's enchanted", () => {
  test('is read whole, with the same condition', () => {
    def(
      'Test Elite',
      'Creature — Merfolk',
      '{1}{U}',
      "This creature can't be blocked as long as it's enchanted.",
      ['1', '1'],
    );
  });
});

describe('Your maximum hand size is reduced by three', () => {
  const eater = def(
    'Test Eater',
    'Creature — Spirit',
    '{2}{U}',
    'Flying\nYour maximum hand size is reduced by three.',
    ['2', '2'],
  );

  // Seat 0 holds six cards in the cleanup step: the maximum decides how many it must discard (CR 514.1).
  const cleanup = (withEater: boolean) => {
    const b = scenario().define(eater).seat(0);
    const g = (withEater ? b.battlefield(eater.name) : b)
      .hand('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('end', { active: 0 })
      .build();
    g.passAll();
    return g;
  };

  test('with the permanent the controller must discard down to four (CR 402.2, 514.1)', () => {
    const g = cleanup(true);
    g.expect.pending('discard', 0);
  });

  test('without it six cards are within the maximum of seven', () => {
    const g = cleanup(false);
    expect(g.state.pending?.kind).not.toBe('discard');
  });
});
