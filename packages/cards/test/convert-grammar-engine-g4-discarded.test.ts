// Malcolm, Alluring Scoundrel: the real card of the golden corpus, imported through the grammar and played through applyAction (CR 510.2, 603.2, 608.2g, 701.9a, 118.9).
// Rulings (Scryfall): the card is cast as the ability resolves; a land cannot be cast; with fewer than four chorus counters only the loot happens.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const MALCOLM = realCard('Malcolm, Alluring Scoundrel');
const BIG = parsed('SYNTHETIC G4 Big Beast', 'Creature — Beast', '', {
  manaCost: '{5}{G}',
  colors: ['G'],
  power: '6',
  toughness: '6',
});
const FILLER = Array.from({ length: 20 }, () => 'Island');

const hit = (counters: number) => {
  const g = scenario({ seats: 3 })
    .define(MALCOLM)
    .define(BIG)
    .seat(0)
    .library(BIG.name, ...FILLER)
    .battlefield(MALCOLM.name, { counters: { chorus: counters } })
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: MALCOLM.name, target: { player: 1 } }]);
  g.advanceTo('combatDamage', { attack: false });
  g.passAll();
  return g;
};

describe('Malcolm, Alluring Scoundrel', () => {
  test('with a fourth chorus counter the discarded card may be cast without paying', () => {
    const g = hit(3);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BIG.name, 'battlefield');
    g.expect.invariants();
  });

  test('declining leaves it in the graveyard', () => {
    const g = hit(3);
    g.act(0).decline();
    g.passAll();
    g.expect.zone(BIG.name, 'graveyard');
  });

  test('with fewer counters the card is only discarded', () => {
    const g = hit(1);
    g.expect.zone(BIG.name, 'graveyard');
    expect(g.state.pending?.kind).toBe('priority');
  });
});
