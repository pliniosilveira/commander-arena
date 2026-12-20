// Issue 1129 (Benevolent Blessing), "Enchanted creature has protection from the chosen color. This effect doesn't remove Auras and Equipment you control that are already attached to it."
// Pins: CR 702.16c and 702.16d (protection from a color: Auras and Equipment of that color can't be attached), CR 704.5m and 704.5n (the state-based actions that remove them; the exception
// keeps the ones of the effect's controller attached before it began), CR 613.7e (an Aura or Equipment gets a new timestamp as it becomes attached), CR 702.16b and 702.16e (the rest of
// protection still applies).
// Cards: the SYNTHETIC Auras and Equipment of this file, the real Grizzly Bears and Lightning Bolt.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BLESSING = 'SYNTHETIC Keeping Ward Aura'; // White Aura: as it enters, choose a color. Enchanted creature has protection from the chosen color. This effect doesn't remove Auras and Equipment you control that are already attached to it.
const RED_AURA = 'SYNTHETIC Red Aura'; // Enchant creature (red).
const RED_BLADE = 'SYNTHETIC Red Blade'; // A red Equipment.
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const blessing = singleFaceCard({
  name: BLESSING,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Enchant creature',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'protection', from: 'chosenColor', keepsAttachedYouControl: true },
      },
    },
  ],
});

const redAura = singleFaceCard({
  name: RED_AURA,
  manaCost: ['R'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Enchant creature',
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
});

const redBlade = singleFaceCard({
  name: RED_BLADE,
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Equip {1}',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] } },
  ],
});

type Placement = { readonly name: string; readonly seat: 0 | 1; readonly before: boolean };

/** Seat 0 controls the Bears and the Blessing; each placement is attached to the Bears before or after the Blessing (in timestamp order). */
const board = (chosen: 'R' | 'U', placements: readonly Placement[]) => {
  const b = scenario({ seats: 3 })
    .define(blessing)
    .define(redAura)
    .define(redBlade)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(BEARS);
  for (const p of placements.filter((x) => x.before && x.seat === 0)) {
    b.battlefield(p.name, { attachedTo: BEARS });
  }
  b.seat(1);
  for (const p of placements.filter((x) => x.before && x.seat === 1)) {
    b.battlefield(p.name, { attachedTo: BEARS });
  }
  b.seat(0).battlefield(BLESSING, { attachedTo: BEARS, chosen: { color: chosen } });
  for (const p of placements.filter((x) => !x.before && x.seat === 0)) {
    b.battlefield(p.name, { attachedTo: BEARS });
  }
  b.seat(1)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain');
  return b
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 1, turn: 2 })
    .build();
};

describe('"This effect doesn\'t remove Auras and Equipment you control that are already attached to it."', () => {
  test('the card data validates, and the applied form is never written', () => {
    expect(validateCard(blessing)).toEqual([]);
    const written = singleFaceCard({
      name: 'SYNTHETIC Bad Keeper',
      manaCost: ['1', 'W'],
      types: ['enchantment'],
      subtypes: ['Aura'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'Enchant creature',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
        {
          kind: 'static',
          static: {
            kind: 'grantKeyword',
            subject: { kind: 'attached' },
            keyword: {
              kind: 'protection',
              from: 'color',
              colors: ['R'],
              keepsAttached: { controller: 0, before: 1 },
            },
          },
        },
      ],
    });
    expect(validateCard(written).length).toBeGreaterThan(0);
  });

  test('a red Aura and a red Equipment of the controller, attached before, stay attached', () => {
    const g = board('R', [
      { name: RED_AURA, seat: 0, before: true },
      { name: RED_BLADE, seat: 0, before: true },
    ]);
    g.passAll();
    g.expect.attached(RED_AURA, BEARS);
    g.expect.attached(RED_BLADE, BEARS);
    g.expect.attached(BLESSING, BEARS);
  });

  test("an opponent's red Aura and red Equipment are removed (CR 704.5m, 704.5n)", () => {
    const g = board('R', [
      { name: RED_AURA, seat: 1, before: true },
      { name: RED_BLADE, seat: 1, before: true },
    ]);
    g.passAll();
    g.expect.zone(RED_AURA, 'graveyard', { seat: 1 });
    g.expect.attached(RED_BLADE, null);
    g.expect.attached(BLESSING, BEARS);
  });

  test('a red Aura of the controller attached after the effect began is removed (CR 613.7e)', () => {
    const g = board('R', [{ name: RED_AURA, seat: 0, before: false }]);
    g.passAll();
    g.expect.zone(RED_AURA, 'graveyard', { seat: 0 });
  });

  test('the rest of protection still applies: a red spell cannot target the creature', () => {
    const g = board('R', [{ name: RED_AURA, seat: 0, before: true }]);
    expect(() => g.act(1).cast(BOLT, { targets: [BEARS], pay: true })).toThrow();
    const blue = board('U', []);
    blue.act(1).cast(BOLT, { targets: [BEARS], pay: true });
  });
});
