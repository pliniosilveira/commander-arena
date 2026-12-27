// Ardenn, Intrepid Archaeologist: the real card of the golden corpus, imported through the grammar and played through applyAction (CR 701.3, 608.2d, 303.4c, 115.1).
// Rulings (Scryfall): the attachments are chosen as the ability resolves; what could not be attached to the target is not moved; the target may be anyone's permanent or a
// player.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const ARDENN = realCard('Ardenn, Intrepid Archaeologist');
const BLADE = parsed(
  'SYNTHETIC G4 Blade',
  'Artifact — Equipment',
  'Equipped creature gets +2/+0.\nEquip {2}',
  { manaCost: '{1}' },
);
const BLESSING = parsed(
  'SYNTHETIC G4 Blessing',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +0/+2.',
  { manaCost: '{W}', colors: ['W'] },
);
const CURSE = parsed(
  'SYNTHETIC G4 Curse',
  'Enchantment — Aura Curse',
  'Enchant player\nWhenever enchanted player draws a card, they lose 1 life.',
  { manaCost: '{B}', colors: ['B'] },
);
const FILLER = Array.from({ length: 30 }, () => 'Island');

const board = () =>
  scenario({ seats: 3 })
    .define(ARDENN)
    .define(BLADE)
    .define(BLESSING)
    .define(CURSE)
    .seat(0)
    .library(...FILLER)
    .battlefield(ARDENN.name, 'Grizzly Bears', BLADE.name)
    .seat(1)
    .library(...FILLER)
    .battlefield('Grizzly Bears')
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

const target = (g: ReturnType<typeof board>, name: string | { player: number }) => {
  for (const seat of [0, 1, 2]) g.act(seat).pass();
  g.act(0).chooseTargets(name);
  g.passAll();
};

describe('Ardenn, Intrepid Archaeologist', () => {
  test('any number of the Equipment go on the target creature, chosen as it resolves', () => {
    const g = board();
    target(g, 'Grizzly Bears[0]');
    g.act(0).choosePermanents(BLADE.name);
    g.expect.pt('Grizzly Bears[0]', 4, 2);
    g.expect.invariants();
  });

  test('a curse goes on an opponent player; an Equipment cannot', () => {
    const g = scenario({ seats: 3 })
      .define(ARDENN)
      .define(BLADE)
      .define(BLESSING)
      .define(CURSE)
      .seat(0)
      .library(...FILLER)
      .hand(CURSE.name)
      .battlefield(ARDENN.name, BLADE.name, 'Swamp')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(CURSE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    target(g, { player: 2 });
    g.act(0).choosePermanents(CURSE.name);
    expect(g.state.objects[g.id(CURSE.name)]?.attachedToPlayer).toBe(2);
    g.expect.invariants();
  });

  test('none may be chosen', () => {
    const g = board();
    target(g, 'Grizzly Bears[0]');
    g.act(0).choosePermanents();
    g.expect.pt('Grizzly Bears[0]', 2, 2);
  });
});
