// Liliana, Heretical Healer // Liliana, Defiant Necromancer (issue 143), read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: "Whenever another nontoken creature you control dies, exile ~, then return her to the battlefield transformed under her owner's control. If you do, create a 2/2 black Zombie
// creature token." (CR 603.6c, 400.7, 712.14a, 608.2c; rules text unchecked): the exile and the return make a new object, which is the planeswalker with its printed loyalty; "if you do" is whether
// she came back, so a second trigger from the same event, whose Liliana is already another object, makes no second Zombie. And the emblem of the -8: "Whenever a creature dies, return it to the
// battlefield under your control at the beginning of the next end step." (CR 114.1, 603.7, 603.10a, 110.2a): the emblem works for every creature, whoever controls it. Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const LILIANA = real('Liliana, Heretical Healer // Liliana, Defiant Necromancer');
const FRONT = 'Liliana, Heretical Healer';
const BACK = 'Liliana, Defiant Necromancer';

const DOOM = parsed('SYNTHETIC Doom Probe', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const CULL = parsed(
  'SYNTHETIC Cull Probe',
  'Sorcery',
  'Destroy all creatures with toughness 2 or less.',
  { manaCost: '{B}' },
);

const loyaltyAbility = (change: number | 'x') =>
  LILIANA.faces[1]?.abilities.findIndex(
    (a) =>
      a.kind === 'activated' && a.cost.some((c) => c.kind === 'loyalty' && c.change === change),
  ) ?? -1;

const lili = (g: { view(seat: 0): { battlefield: readonly { name: string }[] } }) =>
  g.view(0).battlefield.find((o) => o.name === FRONT || o.name === BACK);

function build(options: { readonly foeBears?: number; readonly ownBears?: number } = {}) {
  let s = scenario({ seats: 3 })
    .define(LILIANA)
    .define(DOOM)
    .define(CULL)
    .seat(0)
    .library('Plains', 'Plains')
    .battlefield(LILIANA.name, { label: 'lili' })
    .battlefield('Swamp', 'Swamp');
  for (let i = 0; i < (options.ownBears ?? 1); i++)
    s = s.battlefield('Grizzly Bears', { label: `bear${i}` });
  s = s.hand(DOOM.name, CULL.name).seat(1).library('Plains', 'Plains');
  for (let i = 0; i < (options.foeBears ?? 1); i++)
    s = s.battlefield('Grizzly Bears', { label: `foe${i}` });
  return s.seat(2).library('Plains', 'Plains').at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Liliana, Heretical Healer', () => {
  test('another nontoken creature you control dying flips her and makes a 2/2 black Zombie', () => {
    const g = build();
    g.act(0).cast(DOOM.name, { targets: ['bear0'], pay: true });
    g.passAll();
    expect(lili(g)?.name).toBe(BACK);
    expect(g.view(0).battlefield.find((o) => o.name === BACK)?.counters).toMatchObject({
      loyalty: 3,
    });
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 1 });
    g.expect.pt('Zombie', 2, 2);
    g.expect.derived('Zombie', { colors: ['B'], subtypes: ['Zombie'], types: ['creature'] });
  });

  test("an opponent's creature dying does nothing", () => {
    const g = build();
    g.act(0).cast(DOOM.name, { targets: ['foe0'], pay: true });
    g.passAll();
    expect(lili(g)?.name).toBe(FRONT);
    g.expect.noObject('Zombie');
  });

  test('two creatures dying together: she flips once and only one Zombie is made', () => {
    const g = build({ ownBears: 2 });
    g.act(0).cast(CULL.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(lili(g)?.name).toBe(BACK);
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 1 });
  });
});

describe('Liliana, Defiant Necromancer, the -8 emblem', () => {
  const buildEmblem = () =>
    scenario({ seats: 3 })
      .define(LILIANA)
      .define(DOOM)
      .seat(0)
      .library('Plains', 'Plains')
      .battlefield(LILIANA.name, { label: 'lili', face: 1, counters: { loyalty: 8 } })
      .battlefield('Swamp')
      .hand(DOOM.name)
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield('Grizzly Bears', { label: 'foe' })
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the ability is read', () => {
    expect(loyaltyAbility(-8)).toBeGreaterThanOrEqual(0);
  });

  test('a creature that dies comes back under your control at the next end step', () => {
    const g = buildEmblem();
    g.act(0).activate('lili', { ability: loyaltyAbility(-8) });
    g.passAll();
    g.act(0).cast(DOOM.name, { targets: ['foe'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test('without the emblem the creature stays dead', () => {
    const g = buildEmblem();
    g.act(0).cast(DOOM.name, { targets: ['foe'], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});
