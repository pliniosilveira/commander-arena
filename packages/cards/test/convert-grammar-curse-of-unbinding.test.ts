// Curse of Unbinding (issue 828): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction in an engine scenario.
// Pins: CR 701.20a (Reveal: cards are revealed one at a time until one matches), CR 404.1 (the revealed cards that were not found go to their owner's graveyard), CR 110.2a (the card found
// enters under the control of the Curse's controller), CR 603.2b (the trigger is about the enchanted player's step).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

describe('Curse of Unbinding', () => {
  const curse = real('Curse of Unbinding');

  test('it is valid', () => {
    expect(validateCard(curse)).toEqual([]);
  });

  test('the enchanted player reveals until a creature; it comes to the Curse controller, the rest go to the graveyard', () => {
    const g = scenario({ seats: 2 })
      .define(curse)
      .seat(0)
      .hand(curse.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Swamp', 'Forest', 'Grizzly Bears', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(curse.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone(curse.name, 'battlefield');
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    g.expect.zone('Swamp', 'graveyard');
    g.expect.zone('Forest', 'graveyard');
    g.expect.zone('Plains', 'library');
    g.expect.invariants();
  });
});
