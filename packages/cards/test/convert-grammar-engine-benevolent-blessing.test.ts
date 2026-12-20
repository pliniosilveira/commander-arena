// Issue 1129 (Eriette deck): the real Benevolent Blessing goes through the grammar with no override and is played through applyAction.
// Pins: CR 702.16b-d (protection from the chosen color: no targets, no Auras or Equipment of that color), CR 607.2d (the color chosen as the Aura entered), CR 704.5m and 704.5n (the
// state-based actions the exception holds back for the controller's Auras and Equipment attached before), CR 613.7e. The engine side of the exception is pinned in
// packages/engine/test/scenario-xx-protection-keeps-attached.test.ts.
// The board uses the engine's fixtures (Grizzly Bears, Lightning Bolt, the basic lands) and SYNTHETIC cards.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const BLESSING = real('Benevolent Blessing');
const RED_AURA = parsed('SYNTHETIC Red Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{R}',
  colors: ['R'],
});
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is supported and validates', () => {
  expect(validateCard(BLESSING)).toEqual([]);
});

test('the lowering: protection from the chosen color that keeps your Auras and Equipment attached', () => {
  expect(BLESSING.faces[0]?.abilities.find((a) => a.kind === 'static')).toMatchObject({
    static: {
      kind: 'grantKeyword',
      subject: { kind: 'attached' },
      keyword: { kind: 'protection', from: 'chosenColor', keepsAttachedYouControl: true },
    },
  });
});

test.each([
  "Enchanted creature has protection from the chosen color. This effect doesn't remove Auras you control that are already attached to it.",
  "Enchanted creature has protection from the chosen color. This effect doesn't remove Auras and Equipment that are already attached to it.",
  "Enchanted creature has protection from the chosen color. This effect doesn't remove Auras and Equipment you control.",
])('a near miss is dropped, never half read (SYNTHETIC): %s', (text) => {
  expect(
    dropped(
      ['Enchant creature', 'As this Aura enters, choose a color.', text].join('\n'),
      'enchantment',
      ['Aura'],
    ).stoppedAt,
  ).toBeDefined();
});

describe('Benevolent Blessing', () => {
  // Three seats: seat 1 casts the red spell, seat 2 only watches.
  const board = () =>
    scenario({ seats: 3 })
      .define(BLESSING)
      .define(RED_AURA)
      .seat(0)
      .library(...LIBRARY)
      .hand(BLESSING.name)
      .battlefield('Plains')
      .battlefield('Plains')
      .battlefield(BEARS)
      .battlefield(RED_AURA.name, { attachedTo: BEARS })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('choosing another color: a red spell can target the creature', () => {
    const g = board();
    g.act(0).cast(BLESSING.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('U');
    g.passAll();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('cast on a creature that already wears a red Aura of yours, choosing red: the Aura stays, and red spells cannot target the creature', () => {
    const g = board();
    g.act(0).cast(BLESSING.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.passAll();
    g.expect.attached(BLESSING.name, BEARS);
    g.expect.attached(RED_AURA.name, BEARS);
    g.expect.chosen(BLESSING.name, { color: 'R' });
    g.act(0).pass();
    expect(() => g.act(1).cast(BOLT, { targets: [BEARS], pay: true })).toThrow();
  });
});
