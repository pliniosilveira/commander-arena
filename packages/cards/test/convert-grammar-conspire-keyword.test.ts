// "Conspire" printed on an instant or sorcery (Rally the Galadhrim, Mine Excavation, Ghastly Discovery and others; CR 702.78a): the keyword with its reminder text.
// SYNTHETIC cards carrying real Oracle lines. Played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const REMINDER =
  '(As you cast this spell, you may tap two untapped creatures you control that share a color with it. When you do, copy it and you may choose new targets for the copy.)';
const SPELL = parsed(
  'SYNTHETIC Conspiring Insight',
  'Sorcery',
  `Draw a card.\nConspire ${REMINDER}`,
  { manaCost: '{1}{G}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Forest');

describe('the printed keyword conspire (CR 702.78a)', () => {
  test('the card has the keyword', () => {
    expect(JSON.stringify(SPELL)).toContain('"conspire"');
  });

  test('paying the conspire cost taps two creatures that share a color and the spell is copied', () => {
    const g = scenario({ seats: 2 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .library(...FILLER)
      .battlefield('Forest', 'Forest', 'Grizzly Bears', 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    // The spell and its copy each draw a card.
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('declining casts the spell once', () => {
    const g = scenario({ seats: 2 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .library(...FILLER)
      .battlefield('Forest', 'Forest', 'Grizzly Bears', 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.act(0).decline();
    g.passAll();
    g.expect.handSize(0, 1);
  });
});
