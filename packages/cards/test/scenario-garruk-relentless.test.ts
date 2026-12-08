// Garruk Relentless // Garruk, the Veil-Cursed (issue 143), read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: "When ~ has two or fewer loyalty counters on him, transform him." is a state trigger (CR 603.8, 701.27; rules text unchecked): it triggers when the planeswalker has two or fewer
// loyalty counters, once each time the condition becomes true, not while it has three. "0: ~ deals 3 damage to target creature. That creature deals damage equal to its power to him."
// (CR 120.3, 120.3c, 608.2b): the second sentence is the creature's damage to the planeswalker, which removes that many loyalty counters, and it is dealt even when the first
// sentence killed the creature (state-based actions wait for the ability to finish, CR 704.3). Three seats: only the target creature is touched.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GARRUK = real('Garruk Relentless // Garruk, the Veil-Cursed');
const FRONT = 'Garruk Relentless';
const BACK = 'Garruk, the Veil-Cursed';

const FIGHT_INDEX =
  GARRUK.faces[0]?.abilities.findIndex(
    (a) => a.kind === 'activated' && a.cost.some((c) => c.kind === 'loyalty' && c.change === 0),
  ) ?? -1;

const creature = (name: string, power: string, toughness: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Test', '', { manaCost: '{1}', power, toughness });

const WEAK = creature('Weak Test Creature', '1', '4');
const HARMLESS = creature('Harmless Test Creature', '0', '4');
const STRONG = creature('Strong Test Creature', '2', '2');

function build(foe: ReturnType<typeof creature>, loyalty?: number) {
  return scenario({ seats: 3 })
    .define(GARRUK)
    .define(foe)
    .seat(0)
    .library('Plains', 'Plains')
    .battlefield(
      GARRUK.name,
      loyalty === undefined ? { label: 'garruk' } : { label: 'garruk', counters: { loyalty } },
    )
    .seat(1)
    .library('Plains', 'Plains')
    .battlefield(foe.name, { label: 'foe' })
    .seat(2)
    .library('Plains', 'Plains')
    .battlefield(foe.name, { label: 'bystander' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const garruk = (g: ReturnType<typeof build>) =>
  g.view(0).battlefield.find((o) => o.name === FRONT || o.name === BACK);

describe('Garruk Relentless, the loyalty ability', () => {
  test('the ability is read', () => {
    expect(FIGHT_INDEX).toBeGreaterThanOrEqual(0);
  });

  test('he deals 3 damage to the creature and the creature deals damage equal to its power to him', () => {
    const g = build(WEAK);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    g.expect.damage('foe', 3);
    g.expect.damage('bystander', 0);
    expect(garruk(g)?.counters).toMatchObject({ loyalty: 2 });
  });

  test('a creature with no power deals no damage to him', () => {
    const g = build(HARMLESS);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    expect(garruk(g)?.name).toBe(FRONT);
    expect(garruk(g)?.counters).toMatchObject({ loyalty: 3 });
  });

  test('a creature killed by his 3 damage still deals its damage to him (CR 704.3)', () => {
    const g = build(STRONG, 5);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    g.expect.zone(STRONG.name, 'graveyard', { seat: 1 });
    expect(garruk(g)?.counters).toMatchObject({ loyalty: 3 });
  });
});

describe('Garruk Relentless, the state trigger', () => {
  test('he transforms when he has two or fewer loyalty counters', () => {
    const g = build(WEAK);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    expect(garruk(g)?.name).toBe(BACK);
    expect(garruk(g)?.counters).toMatchObject({ loyalty: 2 });
  });

  test('he does not transform with three loyalty counters', () => {
    const g = build(HARMLESS);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    g.passAll();
    expect(garruk(g)?.name).toBe(FRONT);
  });

  test('he transforms once: the other face is not transformed again by the same count', () => {
    const g = build(WEAK);
    g.act(0).activate('garruk', { ability: FIGHT_INDEX, targets: ['foe'] });
    g.passAll();
    expect(garruk(g)?.name).toBe(BACK);
    g.passAll();
    g.passAll();
    expect(garruk(g)?.name).toBe(BACK);
  });

  test('the other face has no such trigger: he stays transformed at one loyalty counter', () => {
    const g = scenario({ seats: 3 })
      .define(GARRUK)
      .seat(0)
      .library('Plains', 'Plains')
      .battlefield(GARRUK.name, { label: 'garruk', face: 1, counters: { loyalty: 1 } })
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.passAll();
    expect(garruk(g)?.name).toBe(BACK);
  });
});
