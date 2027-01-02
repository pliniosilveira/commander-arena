// Two families, each played through applyAction with the wording of the real cards (no override):
// 1. "As long as equipped creature is a Human, it ..." (Butcher's Cleaver, Bladed Bracers, True-Faith Censer, Sharpened Pitchfork, Silver-Inlaid Dagger,
//    Heavy Mattock, Scrounged Scythe; CR 301.5a, 205.3m, 611.3a),
// 2. "Max speed — This creature has double strike / gets +0/+1 and has vigilance." (Burnout Bashtronaut, Gastal Thrillseeker, Gastal Raider, Streaking
//    Oilgorger, Swiftwing Assailant; CR 702.178a, 702.179e).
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

describe('As long as equipped creature is a Human', () => {
  const cleaver = def(
    'Test Cleaver',
    'Artifact — Equipment',
    '{3}',
    'Equipped creature gets +3/+0.\nAs long as equipped creature is a Human, it has lifelink.\nEquip {3}',
  );
  const bracers = def(
    'Test Bracers',
    'Artifact — Equipment',
    '{2}',
    'Equipped creature gets +1/+1.\nAs long as equipped creature is a Human or an Angel, it has vigilance.\nEquip {2}',
  );
  const human = def('Test Human', 'Creature — Human Soldier', '{1}{W}', '', ['1', '1']);
  const angel = def('Test Angel', 'Creature — Angel', '{1}{W}', '', ['1', '1']);
  const goblin = def('Test Goblin', 'Creature — Goblin', '{1}{R}', '', ['1', '1']);

  const equipped = (equipment: CardDefinition, host: CardDefinition) =>
    scenario()
      .define(equipment)
      .define(host)
      .seat(0)
      .battlefield(host.name, { label: 'host' })
      .battlefield(equipment.name, { attachedTo: 'host' })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('a Human gets the ability, a Goblin does not (CR 301.5a, 611.3a)', () => {
    equipped(cleaver, human).expect.derived(human.name, { keywords: ['lifelink'] });
    equipped(cleaver, goblin).expect.derived(goblin.name, { keywords: [] });
  });

  test('"a Human or an Angel" gives it to either, and to nothing else', () => {
    equipped(bracers, human).expect.derived(human.name, { keywords: ['vigilance'] });
    equipped(bracers, angel).expect.derived(angel.name, { keywords: ['vigilance'] });
    equipped(bracers, goblin).expect.derived(goblin.name, { keywords: [] });
  });

  test('the wordings of the other cards read too, with "it gets an additional +1/+0"', () => {
    def(
      'Test Censer',
      'Artifact — Equipment',
      '{2}',
      'Equipped creature gets +1/+1 and has vigilance.\nAs long as equipped creature is a Human, it gets an additional +1/+0.\nEquip {2}',
    );
    def(
      'Test Pitchfork',
      'Artifact — Equipment',
      '{1}',
      'Equipped creature has first strike.\nAs long as equipped creature is a Human, it gets +1/+1.\nEquip {1}',
    );
  });
});

describe('Max speed — a statement of the creature itself', () => {
  const engine = def(
    'Test Bashtronaut',
    'Creature — Human Pilot',
    '{1}{R}',
    'Menace\nStart your engines!\nMax speed — This creature has double strike.',
    ['2', '1'],
  );
  const pumped = def(
    'Test Assailant',
    'Creature — Human Pilot',
    '{1}{W}',
    'Flying\nStart your engines!\nMax speed — This creature gets +0/+1 and has vigilance.',
    ['2', '1'],
  );
  const at = (card: CardDefinition, speed: number) =>
    scenario()
      .define(card)
      .seat(0)
      .speed(speed)
      .battlefield(card.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('the ability works at max speed only (CR 702.178a, 702.179e)', () => {
    at(engine, 4).expect.derived(engine.name, {
      keywords: ['menace', 'startYourEngines', 'doubleStrike'],
    });
    at(engine, 3).expect.derived(engine.name, { keywords: ['menace', 'startYourEngines'] });
  });

  test('"gets +0/+1 and has vigilance" is two statements gated the same way', () => {
    at(pumped, 4).expect.derived(pumped.name, {
      keywords: ['flying', 'startYourEngines', 'vigilance'],
    });
    at(pumped, 1).expect.derived(pumped.name, { keywords: ['flying', 'startYourEngines'] });
  });
});

describe('If damage would be dealt to ~, put that many counters on it instead', () => {
  const hydra = def(
    'Test Hydra',
    'Creature — Hydra',
    '{2}{G}',
    'If damage would be dealt to ~, put that many +1/+1 counters on it instead.',
    ['1', '1'],
  );
  const lich = def(
    'Test Lichen',
    'Creature — Fungus',
    '{2}{G}',
    'If damage would be dealt to ~, put that many -1/-1 counters on it instead.',
    ['3', '3'],
  );

  test('the damage is not dealt and the counters are put on it (CR 614.1a, 122.6, 120.3)', () => {
    expect(hydra.faces[0]?.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'preventDamageToThis',
          subject: { kind: 'this' },
          scope: 'all',
          countersPrevented: '+1/+1',
        },
      },
    ]);
    expect(lich.faces[0]?.abilities[0]).toMatchObject({
      static: { countersPrevented: '-1/-1', subject: { kind: 'this' } },
    });
  });

  test('a burn spell puts counters instead of marking damage', () => {
    const g = scenario()
      .define(hydra)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain', hydra.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [hydra.name], pay: true });
    g.passAll();
    g.expect.damage(hydra.name, 0);
    g.expect.counters(hydra.name, { '+1/+1': 3 });
  });
});
