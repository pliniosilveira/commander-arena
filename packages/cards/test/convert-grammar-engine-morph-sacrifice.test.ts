// "Morph—Sacrifice another creature." and "As this Aura is turned face up, you may attach it to a creature." through the grammar and the engine (CR 702.37e, 118.3, 701.21a, 303.4f):
// a SYNTHETIC card is parsed from the real shape of the lines (the text of Gift of Doom; the name is not), imported as supported, cast face down for {3} with no target, turned face up for the
// sacrifice of another creature, and attached to a creature as it turns. The engine side is in packages/engine/test/scenario-xx-morph-sacrifice.test.ts.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const GIFT = parsed(
  'SYNTHETIC Parsed Morph Gift',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature has deathtouch and indestructible.\nMorph—Sacrifice another creature. (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its morph cost.)\nAs this Aura is turned face up, you may attach it to a creature.',
  { manaCost: '{4}{B}', colors: ['B'] },
);

type Builder = ReturnType<typeof scenario>;

function game(place: (b: Builder) => Builder, seats = 2) {
  let b = place(scenario({ seats }).seat(0).life(20)).library(...FILLER);
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .life(20)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('"Morph—Sacrifice another creature." runs as written', () => {
  test('the lowering is the morph cost that sacrifices another creature, and the attach ability', () => {
    expect(GIFT.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'morph',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        turnUpSacrifice: { types: ['creature'], other: true },
      },
    ]);
    expect(JSON.stringify(GIFT.faces[0]?.abilities)).toContain('"asTurnedFaceUpAttach"');
  });

  test('cast face down for {3}, turned face up for a sacrifice of another creature and attached to a creature of an opponent', () => {
    const g = game(
      (b) =>
        b
          .define(GIFT)
          .hand(GIFT.name)
          .battlefield('Swamp', { count: 3 })
          .seat(0)
          .battlefield('Grizzly Bears')
          .seat(1)
          .battlefield('Serra Angel'),
      3,
    );
    g.act(0).cast(GIFT.name, { alternative: 'morph', pay: true });
    g.pass();
    g.pass();
    g.pass();
    expect(g.object(GIFT.name).faceDown?.by).toBe('morph');
    g.expect.pt(GIFT.name, 2, 2);
    g.act(0).turnFaceUp(GIFT.name);
    g.act(0).choosePermanents('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.act(0).choosePermanents({ name: 'Serra Angel', seat: 1 });
    g.expect.attached(GIFT.name, 'Serra Angel');
    g.expect.derived('Serra Angel', {
      keywords: ['flying', 'vigilance', 'deathtouch', 'indestructible'],
    });
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('with no other creature it cannot be turned face up', () => {
    const g = game((b) => b.define(GIFT).battlefield(GIFT.name, { faceDown: 'morph' }));
    g.expect.illegal(0, { turnFaceUp: GIFT.name });
  });
});
