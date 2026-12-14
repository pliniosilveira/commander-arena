// "Domain — ... for each basic land type among lands you control" / "the number of basic land types among lands you control" (Leyline Binding, Herd Migration, Wayfaring Giant, Tribal
// Flames and the other Domain cards; CR 205.3i, 207.2c, 608.2c): how many of the five basic land types the lands you control have between them, each once. SYNTHETIC cards carrying the
// real Oracle lines; played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const MIGRATION = parsed(
  'SYNTHETIC Beast Migration',
  'Sorcery',
  'Create a 3/3 green Beast creature token for each basic land type among lands you control.',
  { manaCost: '{3}{G}' },
);
const FLAMES = parsed(
  'SYNTHETIC Domain Flames',
  'Sorcery',
  '~ deals X damage to any target, where X is the number of basic land types among lands you control.',
  { manaCost: '{R}' },
);
const BINDING = parsed(
  'SYNTHETIC Domain Binding',
  'Enchantment',
  'This spell costs {1} less to cast for each basic land type among lands you control.',
  { manaCost: '{3}{W}' },
);
const PUMP = parsed(
  'SYNTHETIC Domain Pump',
  'Instant',
  'Target creature gets +1/+1 until end of turn for each basic land type among lands you control.',
  { manaCost: '{G}' },
);

describe('basic land types among lands you control (CR 205.3i)', () => {
  test('the cards are valid', () => {
    for (const c of [MIGRATION, FLAMES, BINDING, PUMP]) expect(validateCard(c), c.name).toEqual([]);
  });

  test('each basic land type counts once, however many lands have it', () => {
    const g = scenario()
      .define(MIGRATION)
      .seat(0)
      .library('Island', 'Island')
      .hand(MIGRATION.name)
      .battlefield('Forest', { count: 3 })
      .battlefield('Island', { count: 2 })
      .battlefield('Mountain')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MIGRATION.name, { pay: true });
    g.passAll();
    const beasts = Object.values(g.state.objects).filter(
      (o) => o.token !== null && o.zone === 'battlefield',
    );
    expect(beasts).toHaveLength(3);
    g.expect.invariants();
  });

  test('"where X is the number of basic land types" is the same count', () => {
    const g = scenario()
      .define(FLAMES)
      .seat(0)
      .library('Island', 'Island')
      .hand(FLAMES.name)
      .battlefield('Forest')
      .battlefield('Mountain', { count: 2 })
      .battlefield('Plains')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(FLAMES.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test('the spell costs {1} less for each type: two types make {3}{W} cost {1}{W}', () => {
    const g = scenario()
      .define(BINDING)
      .seat(0)
      .library('Island', 'Island')
      .hand(BINDING.name)
      .battlefield('Plains', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BINDING.name, { pay: true });
    g.passAll();
    g.expect.zone(BINDING.name, 'battlefield', { seat: 0 });
  });

  test("only the lands of the player count, not the opponent's", () => {
    const g = scenario()
      .define(PUMP)
      .seat(0)
      .library('Island', 'Island')
      .hand(PUMP.name)
      .battlefield('Forest', 'Grizzly Bears')
      .seat(1)
      .library('Island', 'Island')
      .battlefield('Mountain', 'Plains', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(PUMP.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.pt('Grizzly Bears', 3, 3);
  });
});

describe('the wordings that stay unread', () => {
  test.each([
    'Create a 3/3 green Beast creature token for each land type among lands you control.',
    // a static P/T per count is another engine feature
    'This creature gets +1/+1 for each basic land type among lands you control.',
    'Create a 3/3 green Beast creature token for each basic land type.',
    'Create a 3/3 green Beast creature token for each basic land type among the lands you control.',
    'Create a 3/3 green Beast creature token for each basic land type among cards in your graveyard.',
  ])('SYNTHETIC near miss: %s', (text) => {
    expect(dropped(text, 'sorcery'), text).toBeTruthy();
  });
});
