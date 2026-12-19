// Issue 1129 (Eriette deck): the real Rune of Mortality goes through the grammar with no override and is played through applyAction.
// Pins: CR 303.4b and 205.3g (the condition reads what the enchanted permanent is now: a creature, or an Equipment), CR 301.5 and 613.1f (the Equipment has the quoted ability as its
// own, so "equipped creature" is the creature that Equipment is attached to), CR 604.1 (a static ability gives nothing while its condition is false).
// The board uses the engine's fixtures (Grizzly Bears, the basic lands) and a SYNTHETIC Equipment.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const RUNE = real('Rune of Mortality');
const BLADE = parsed(
  'SYNTHETIC Blade',
  'Artifact — Equipment',
  'Equipped creature gets +1/+1.\nEquip {1}',
  { manaCost: '{1}' },
);
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Swamp');

test('the card is supported and validates', () => {
  expect(validateCard(RUNE)).toEqual([]);
});

test('the lowering: deathtouch for a creature host, and the quoted ability for an Equipment host', () => {
  const statics = RUNE.faces[0]?.abilities.filter((a) => a.kind === 'static') ?? [];
  expect(statics).toMatchObject([
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'deathtouch' },
      },
      condition: {
        kind: 'objectMatches',
        of: { kind: 'attached' },
        filter: { types: ['creature'] },
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached' },
        ability: {
          kind: 'static',
          static: {
            kind: 'grantKeyword',
            subject: { kind: 'attached' },
            keyword: { kind: 'deathtouch' },
          },
        },
      },
      condition: {
        kind: 'objectMatches',
        of: { kind: 'attached' },
        filter: { subtypes: ['Equipment'] },
      },
    },
  ]);
});

describe('Rune of Mortality', () => {
  // Three seats: the ability names no player, and the third seat only watches.
  const board = (options: { readonly bladeOn?: string } = {}) => {
    const b = scenario({ seats: 3 })
      .define(RUNE)
      .define(BLADE)
      .seat(0)
      .library(...LIBRARY)
      .hand(RUNE.name)
      .battlefield('Swamp')
      .battlefield('Swamp')
      .battlefield(BEARS);
    b.battlefield(BLADE.name, options.bladeOn === undefined ? {} : { attachedTo: options.bladeOn });
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('on a creature: it draws a card and the creature has deathtouch', () => {
    const g = board();
    g.act(0).cast(RUNE.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    g.expect.attached(RUNE.name, BEARS);
    g.expect.handSize(0, 1);
    g.expect.derived(BEARS, { keywords: ['deathtouch'] });
  });

  test('on an Equipment attached to a creature: the equipped creature has deathtouch, the Equipment does not', () => {
    const g = board({ bladeOn: BEARS });
    g.act(0).cast(RUNE.name, { targets: [BLADE.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.attached(RUNE.name, BLADE.name);
    g.expect.handSize(0, 1);
    g.expect.derived(BEARS, { keywords: ['deathtouch'] });
    g.expect.derived(BLADE.name, { keywords: ['equip'] });
    g.expect.pt(BEARS, 3, 3);
  });

  test('on an Equipment attached to nothing: no creature has deathtouch until it is equipped', () => {
    const g = board();
    g.act(0).cast(RUNE.name, { targets: [BLADE.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.derived(BLADE.name, { keywords: ['equip'] });
  });
});
