// Ordeal of Nylea, run through the engine as written: a SYNTHETIC card with the wording of the real one.
// "Enchant creature / Whenever enchanted creature attacks, put a +1/+1 counter on it. Then if it has three or more +1/+1 counters on it, sacrifice this Aura. /
// When you sacrifice this Aura, search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle."
// Pins: CR 603.2 (the trigger), CR 122.1 (counters), CR 608.2c (the condition is read as the instruction is reached), CR 701.21a (sacrifice), CR 603.10a (a "when you sacrifice"
// ability of the permanent itself looks back at it), CR 701.23 (search).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = ['Forest', 'Island', 'Mountain'];

const ordeal = parsed(
  'SYNTHETIC Parsed Ordeal',
  'Enchantment — Aura',
  'Enchant creature\nWhenever enchanted creature attacks, put a +1/+1 counter on it. Then if it has three or more +1/+1 counters on it, sacrifice ~.\nWhen you sacrifice ~, search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.',
  { manaCost: '{1}{G}' },
);
const bear = parsed('SYNTHETIC Parsed Bear 2/2', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});

describe('the lowering', () => {
  test('the counter test reads the enchanted creature, and the sacrifice trigger names the Aura itself', () => {
    const text = JSON.stringify(ordeal.faces[0]?.abilities);
    expect(text).toContain('"countersAtLeast":{"counter":"+1/+1","count":3}');
    expect(text).toContain('"permanentSacrificed"');
    expect(text).toContain('"self":true');
  });
});

function table(counters: number) {
  const g = scenario({ seats: 3 })
    .define(ordeal)
    .define(bear)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(bear.name, {
      label: 'bear',
      ...(counters > 0 ? { counters: { '+1/+1': counters } } : {}),
    })
    .battlefield(ordeal.name, { label: 'ordeal', attachedTo: 'bear' })
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: 'bear', target: { player: 2 } }]);
  return g;
}

describe('playing it with 3 seats', () => {
  test('with fewer than three counters after the new one, the Aura stays', () => {
    const g = table(1);
    g.passAll();
    g.expect.counters('bear', { '+1/+1': 2 });
    g.expect.zone(ordeal.name, 'battlefield');
  });

  test('the third counter sacrifices the Aura, and its controller searches for two basic lands put onto the battlefield tapped', () => {
    const g = table(2);
    g.passAll();
    g.expect.counters('bear', { '+1/+1': 3 });
    g.expect.zone(ordeal.name, 'graveyard', { seat: 0 });
    // The "when you sacrifice this Aura" ability goes on the stack, looking back at the Aura as it was on the battlefield.
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards('Forest', 'Island');
    // The two lands are on the battlefield, tapped, besides the creature (the Aura is in the graveyard).
    const lands = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.owner === 0 && o.id !== g.id('bear'),
    );
    expect(lands).toHaveLength(2);
    expect(lands.every((o) => o.tapped)).toBe(true);
    g.expect.librarySize(0, 1);
    g.expect.invariants();
  });

  test('an Aura that stays on the battlefield does not search', () => {
    const g = table(0);
    g.expect.zone(ordeal.name, 'battlefield');
    g.passAll();
    g.expect.librarySize(0, 3);
  });
});
