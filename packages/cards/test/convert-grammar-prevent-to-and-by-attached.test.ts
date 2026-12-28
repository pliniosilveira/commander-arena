// "Prevent all combat damage that would be dealt to and dealt by enchanted creature." (Sandskin, Gaseous Form, Ghostly Possession, Heart of Light), SYNTHETIC Auras with the real
// wordings. Pins: CR 615.1 (prevention effects: the damage dealt to the creature and the damage it deals are both never dealt), CR 303.4 (an Aura's effect is on the permanent it
// enchants), CR 510.2 (combat damage), CR 120.2 (damage that is not combat damage is not prevented by a combat-only effect).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const FOG_AURA = parsed(
  'SYNTHETIC Combat Fog Aura',
  'Enchantment — Aura',
  'Enchant creature\nPrevent all combat damage that would be dealt to and dealt by enchanted creature.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const ALL_AURA = parsed(
  'SYNTHETIC Total Fog Aura',
  'Enchantment — Aura',
  'Enchant creature\nPrevent all damage that would be dealt to and dealt by enchanted creature.',
  { manaCost: '{2}{W}', colors: ['W'] },
);
const BRUISER = parsed('SYNTHETIC Bruiser', 'Creature — Ogre', '', {
  manaCost: '{2}{R}',
  colors: ['R'],
  power: '3',
  toughness: '3',
});
const WALL = parsed('SYNTHETIC Brick', 'Creature — Wall', '', {
  manaCost: '{1}{W}',
  colors: ['W'],
  power: '2',
  toughness: '4',
});
const FILLER = Array.from({ length: 6 }, () => 'Plains');

describe('the cards are valid, with both prevention effects on the enchanted creature', () => {
  test.each([FOG_AURA, ALL_AURA])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });

  test('a prevention of the damage dealt to it and one of the damage it deals', () => {
    const statics = (FOG_AURA as CardDefinition).faces[0]?.abilities.filter(
      (a) => a.kind === 'static',
    );
    expect(statics).toEqual([
      {
        kind: 'static',
        static: { kind: 'preventDamageToThis', subject: { kind: 'attached' }, scope: 'combat' },
      },
      {
        kind: 'static',
        static: { kind: 'preventDamageAround', scope: 'combat', events: 'dealtByAttached' },
      },
    ]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'Enchant creature\nPrevent all combat damage that would be dealt to and dealt by enchanted creature this turn.',
    'Enchant creature\nPrevent all combat damage that would be dealt to and dealt by enchanted creatures.',
    'Enchant creature\nPrevent all combat damage that would be dealt to and dealt by enchanted creature',
    'Enchant creature\nPrevent all combat damage that would be dealt to and by enchanted creature.',
    'Enchant creature\nPrevent the next 3 damage that would be dealt to and dealt by enchanted creature.',
  ])('%s', (text) => {
    expect(dropped(text, 'enchantment'), text).toBeDefined();
  });
});

describe('the enchanted creature takes and deals no combat damage (CR 615.1)', () => {
  const combat = (aura: CardDefinition, enchantAttacker: boolean) => {
    const g = scenario()
      .define(aura)
      .define(BRUISER)
      .define(WALL)
      .seat(0)
      .battlefield(BRUISER.name, { label: 'attacker' })
      .battlefield(aura.name, { attachedTo: enchantAttacker ? 'attacker' : 'wall' })
      .library(...FILLER)
      .seat(1)
      .battlefield(WALL.name, { label: 'wall' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BRUISER.name }]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: BRUISER.name }]);
    g.advanceTo('endOfCombat');
    return g;
  };

  test('on the attacker: neither it nor the creature that blocks it is dealt damage', () => {
    const g = combat(FOG_AURA as CardDefinition, true);
    expect(g.state.objects[g.id('attacker')]?.damage).toBe(0);
    expect(g.state.objects[g.id('wall')]?.damage).toBe(0);
    g.expect.invariants();
  });

  test('on the blocker: the same, whichever way round', () => {
    const g = combat(FOG_AURA as CardDefinition, false);
    expect(g.state.objects[g.id('attacker')]?.damage).toBe(0);
    expect(g.state.objects[g.id('wall')]?.damage).toBe(0);
    g.expect.invariants();
  });
});

describe('only the damage of its scope is prevented', () => {
  const bolt = (aura: CardDefinition) => {
    const g = scenario()
      .define(aura)
      .define(BRUISER)
      .seat(0)
      .battlefield(BRUISER.name, { label: 'host' })
      .battlefield(aura.name, { attachedTo: 'host' })
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: ['host'] });
    g.passAll();
    return g;
  };

  test('a combat-only Aura lets a Lightning Bolt hurt the creature', () => {
    const g = bolt(FOG_AURA as CardDefinition);
    g.expect.zone(BRUISER.name, 'graveyard');
  });

  test('an Aura for all damage does not', () => {
    const g = bolt(ALL_AURA as CardDefinition);
    expect(g.state.objects[g.id('host')]?.damage).toBe(0);
  });
});
