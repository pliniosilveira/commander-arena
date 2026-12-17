// SYNTHETIC Auras carrying real Oracle lines (Stab Wound, Lingering Death, Cursed Land): "At the beginning of the upkeep of enchanted creature's controller, that player ...".
// Pins CR 503.1a (upkeep step), 513.1a (end step), 603.2b (a step trigger happens as the step begins), 303.4 (an Aura is attached to a permanent), 108.4 and 110.2 (the controller of the
// permanent it is attached to, as it is now, not its owner).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, read } from './parser-p5-helpers';

const WOUND = parsed(
  'Synthetic Stab Wound',
  'Enchantment — Aura',
  "Enchant creature\nAt the beginning of the upkeep of enchanted creature's controller, that player loses 2 life.",
  { manaCost: '{2}{B}' },
);
const LASH = parsed(
  'Synthetic Evening Lash',
  'Enchantment — Aura',
  "Enchant creature\nAt the beginning of the end step of enchanted creature's controller, that player loses 3 life.",
  { manaCost: '{2}{B}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Plains');

function game() {
  return scenario({ seats: 2 })
    .define(WOUND)
    .define(LASH)
    .seat(0)
    .battlefield(WOUND.name, { attachedTo: 'Grizzly Bears' })
    .library(...FILLER)
    .seat(1)
    .battlefield('Grizzly Bears')
    .library(...FILLER)
    .at('end', { active: 1, turn: 2 })
    .build();
}

describe('"At the beginning of the upkeep of enchanted creature\'s controller, that player loses 2 life."', () => {
  test('the lowering is a step trigger of the controller of the enchanted permanent', () => {
    const trigger = WOUND.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'step', step: 'upkeep', whose: 'enchantedController' },
    });
  });

  test("the enchanted creature's controller loses the life in their upkeep, not the Aura's controller", () => {
    const g = game();
    g.advanceTo('upkeep', { turn: 3 });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.advanceTo('upkeep', { turn: 4 });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test("an Aura on its own controller's creature makes that player lose the life", () => {
    const g = scenario({ seats: 2 })
      .define(WOUND)
      .seat(0)
      .battlefield('Grizzly Bears', { label: 'mine' })
      .battlefield(WOUND.name, { attachedTo: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('end', { active: 1, turn: 2 })
      .build();
    g.advanceTo('upkeep', { turn: 3 });
    g.passAll();
    g.expect.life(0, 38);
    g.expect.life(1, 40);
  });

  test('the end step wording reads the same way', () => {
    expect(
      read(
        "At the beginning of the end step of enchanted creature's controller, that player loses 3 life.",
        'enchantment',
        ['Aura'],
      ).unparsed,
    ).toEqual([]);
  });

  test('another wording stays unread', () => {
    expect(
      dropped(
        "At the beginning of the upkeep of enchanted creature's owner, that player loses 2 life.",
        'enchantment',
        ['Aura'],
      ),
    ).toBeDefined();
  });
});
