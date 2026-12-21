// Sythis deck (issue 1207): the five cards the engine could not run. Each is the real card of the golden corpus; the other cards are SYNTHETIC (named so).
// Run through applyAction, with three seats, so that no card assumes a single opponent.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ARCHIVIST = real('Elvish Archivist');
const SHRINE = parsed('SYNTHETIC Sythis Shrine', 'Enchantment', '', { manaCost: '{G}' });
const ALTAR = parsed('SYNTHETIC Sythis Altar', 'Enchantment', '', { manaCost: '{G}' });

describe('Elvish Archivist: "Whenever one or more enchantments you control enter, draw a card. This ability triggers only once each turn." (CR 603.2c, 603.2h)', () => {
  function game() {
    return scenario({ seats: 3 })
      .define(ARCHIVIST)
      .define(SHRINE)
      .define(ALTAR)
      .seat(0)
      .battlefield(ARCHIVIST.name)
      .battlefield('Forest', { count: 2 })
      .hand(SHRINE.name, ALTAR.name)
      .library('Plains', { count: 5 })
      .seat(1)
      .hand(SHRINE.name)
      .battlefield('Forest')
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('an enchantment of yours that enters draws a card, and only once each turn', () => {
    const g = game();
    g.act(0).cast(SHRINE.name, { pay: true });
    g.passAll();
    g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 4);
    g.act(0).cast(ALTAR.name, { pay: true });
    g.passAll();
    g.expect.zone(ALTAR.name, 'battlefield', { seat: 0 });
    g.expect.stack([]);
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });
});
