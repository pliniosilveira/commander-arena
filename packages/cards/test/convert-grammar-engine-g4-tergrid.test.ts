// Tergrid, God of Fright // Tergrid's Lantern: the real card of the golden corpus, imported through the grammar and played through applyAction (CR 603.2, 603.2c, 701.9a,
// 701.21a, 110.4a, 118.12a). Rulings (Scryfall): a permanent card is an artifact, creature, enchantment, land or planeswalker card (and a battle); Tergrid triggers for a
// permanent sacrificed to pay a cost; the player may always lose 3 life to the Lantern, and cannot choose to sacrifice or discard what they cannot.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const TERGRID = realCard("Tergrid, God of Fright // Tergrid's Lantern");
const DISCARD = parsed('SYNTHETIC G4 Mind Rot', 'Sorcery', 'Target player discards a card.', {
  manaCost: '{B}',
  colors: ['B'],
});
const EDICT = parsed('SYNTHETIC G4 Edict', 'Sorcery', 'Target player sacrifices a creature.', {
  manaCost: '{B}',
  colors: ['B'],
});
const BEAST = parsed('SYNTHETIC G4 Beast', 'Creature — Beast', '', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '3',
  toughness: '3',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

const board = (theirHand: string[], theirField: string[] = []) =>
  scenario({ seats: 3 })
    .define(TERGRID)
    .define(DISCARD)
    .define(EDICT)
    .define(BEAST)
    .seat(0)
    .library(...FILLER)
    .hand(DISCARD.name, EDICT.name)
    .battlefield(TERGRID.name, 'Swamp', 'Swamp')
    .seat(1)
    .library(...FILLER)
    .hand(...theirHand)
    .battlefield(...theirField)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('Tergrid, God of Fright', () => {
  test('a permanent card an opponent discards may be put onto the battlefield under your control', () => {
    const g = board([BEAST.name]);
    g.act(0).cast(DISCARD.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEAST.name, 'battlefield');
    expect(g.state.objects[g.id(BEAST.name)]?.controller).toBe(0);
    g.expect.invariants();
  });

  test('an instant or sorcery card discarded does nothing', () => {
    const g = board([DISCARD.name]);
    g.act(0).cast(DISCARD.name + '[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a creature an opponent sacrifices may be taken', () => {
    const g = board([], [BEAST.name]);
    g.act(0).cast(EDICT.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEAST.name, 'battlefield');
    expect(g.state.objects[g.id(BEAST.name)]?.controller).toBe(0);
  });

  describe("Tergrid's Lantern", () => {
    const lantern = (theirHand: string[], theirField: string[]) => {
      const g = scenario({ seats: 3 })
        .define(TERGRID)
        .define(BEAST)
        .seat(0)
        .library(...FILLER)
        .battlefield(TERGRID.name, { face: 1 })
        .seat(1)
        .library(...FILLER)
        .hand(...theirHand)
        .battlefield(...theirField)
        .seat(2)
        .library(...FILLER)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).activate("Tergrid's Lantern", { targets: [{ player: 1 }] });
      return g;
    };

    test('a player with nothing to give loses 3 life without being asked', () => {
      const g = lantern([], []);
      g.passAll();
      g.expect.life(1, 37);
    });

    test('the player may discard a card instead', () => {
      const g = lantern([BEAST.name], []);
      g.passAll();
      g.act(1).accept();
      g.passAll();
      g.expect.life(1, 40);
      g.expect.zone(BEAST.name, 'graveyard');
    });

    test('the player may lose 3 life instead of doing either', () => {
      const g = lantern([BEAST.name], [BEAST.name]);
      g.passAll();
      g.act(1).decline();
      g.act(1).decline();
      g.passAll();
      g.expect.life(1, 37);
    });
  });
});
