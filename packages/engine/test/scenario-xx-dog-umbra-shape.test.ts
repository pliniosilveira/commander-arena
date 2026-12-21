// "As long as another player controls enchanted creature, it can't attack or block. Otherwise, this Aura has umbra armor." (Dog Umbra, issue 1166): two static abilities of the
// Aura, one with the condition and one with its negation, the engine's `attachedControlledByAnother`.
// Pins: CR 611.3a (a static ability's effect applies while its condition holds, looked at all the time), CR 613.1b, 613.1f (control is a layer 2 effect, read before the layer 6 grant
// of umbra armor), CR 702.89a (Umbra armor), CR 508.1a, 509.1a (restrictions on attacking and blocking). Scryfall rulings (2024-06-07, Dog Umbra): the Aura checks continuously whether
// the controller of the enchanted creature differs from its own; if either permanent changes controllers, the effect may change.
// Cards: the SYNTHETIC "Watchdog Umbra" of this file, the real Grizzly Bears, Llanowar Elves, Wall of Stone, Lightning Bolt and basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const UMBRA = 'SYNTHETIC Watchdog Umbra';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const ELVES = 'Llanowar Elves';
const LIBRARY = ['Mountain', 'Mountain', 'Mountain'] as const;

const ANOTHER_CONTROLS = { kind: 'attachedControlledByAnother' } as const;

const umbra = singleFaceCard({
  name: UMBRA,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    "Flash\nEnchant creature\nAs long as another player controls enchanted creature, it can't attack or block. Otherwise, this Aura has umbra armor.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'attached' }, restriction: 'cantAttack' },
      condition: ANOTHER_CONTROLS,
    },
    {
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'attached' }, restriction: 'cantBlock' },
      condition: ANOTHER_CONTROLS,
    },
    {
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'this' },
        ability: { kind: 'replacement', replacement: { kind: 'umbraArmor' } },
      },
      condition: { kind: 'not', term: ANOTHER_CONTROLS },
    },
  ],
});

describe("Dog Umbra's shape: a restriction while another player controls the host, umbra armor otherwise", () => {
  test("on its controller's own creature: the creature attacks, and umbra armor saves it from lethal damage", () => {
    const g = scenario()
      .seat(0)
      .define(umbra)
      .battlefield(BEARS)
      .battlefield(UMBRA, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .build();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.damage(BEARS, 0);
    g.expect.zone(UMBRA, 'graveyard', { seat: 0 });
  });

  test("on an opponent's creature: it can't attack, and no umbra armor saves it", () => {
    const g = scenario()
      .seat(0)
      .define(umbra)
      .battlefield('Mountain')
      .battlefield(UMBRA, { attachedTo: BEARS })
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test("an Aura an opponent controls on a creature: the creature can't attack, its other creatures can", () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS, ELVES)
      .library(...LIBRARY)
      .seat(1)
      .define(umbra)
      .battlefield(UMBRA, { attachedTo: BEARS })
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(BEARS, false);
    g.expect.canAttack(ELVES, true);
  });

  test("on its controller's own creature: the creature can attack", () => {
    const g = scenario()
      .seat(0)
      .define(umbra)
      .battlefield(BEARS)
      .battlefield(UMBRA, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(BEARS, true);
  });

  test("on an opponent's creature: it can't block, the opponent's other creature can", () => {
    const g = scenario()
      .seat(0)
      .define(umbra)
      .battlefield(BEARS)
      .battlefield(UMBRA, { attachedTo: ELVES })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ELVES, 'Wall of Stone')
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BEARS]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.canBlock(ELVES, BEARS, false);
    g.expect.canBlock('Wall of Stone', BEARS, true);
  });

  test('the controller of the creature changes: a stolen creature is restricted and loses the protection', () => {
    const g = scenario()
      .seat(0)
      .define(umbra)
      .battlefield('Mountain')
      .battlefield(UMBRA, { attachedTo: BEARS })
      .battlefield(BEARS, { controller: 1 })
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(UMBRA, 'graveyard', { seat: 0 });
  });

  test('validateCard: the Aura gives itself umbra armor; a creature can not', () => {
    expect(validateCard(umbra)).toEqual([]);
    const face = umbra.faces[0];
    if (face === undefined) throw new Error('no face');
    const creature = {
      ...umbra,
      faces: [
        {
          ...face,
          types: ['creature'],
          subtypes: ['Dog'],
          power: 2,
          toughness: 2,
          abilities: face.abilities.slice(4),
        },
      ],
    };
    expect(validateCard(creature as never).map((i) => i.message)).toContain(
      'only an Aura gives itself umbra armor',
    );
  });
});
