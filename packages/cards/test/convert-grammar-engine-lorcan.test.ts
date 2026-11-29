// Lorcan, Warlock Collector through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The
// name and the lines are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Giant Spider).
// Pins: CR 603.2 and 404.1 (a creature card put into an opponent's graveyard from anywhere triggers it, whoever the opponent is), CR 119.4 (the life is paid as the offer resolves and the
// card comes back only when it was paid), CR 202.3 (the life is the mana value of that card), CR 110.2a (it enters under the control of the player who puts it there), CR 205.3
// (the Warlock type is for good) and the Scryfall ruling that only a creature card the graveyard holds counts.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // {1}{G}, mana value 2, a 2/2 Bear
const SPIDER = 'Giant Spider'; // a 2/4 with reach
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const LORCAN = parsed(
  'Lorcan, Warlock Collector',
  'Legendary Creature — Devil',
  "Flying\nWhenever a creature card is put into an opponent's graveyard from anywhere, you may pay life equal to its mana value. If you do, put it onto the battlefield under your control. It's a Warlock in addition to its other types.\nIf a Warlock you control would die, exile it instead.",
  { manaCost: '{5}{B}{B}', colors: ['B'], power: '6', toughness: '6' },
);

/** Seat 0 has Lorcan and Bears; seat 1 attacks seat 2 with Bears, and seat 2 blocks with the Spider (which survives) or with its own Bears. */
const attack = (blocker: string) => {
  const g = scenario({ seats: 3 })
    .define(LORCAN)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(LORCAN.name)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(blocker)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([{ attacker: { name: BEARS, seat: 1 }, target: { player: 2 } }]);
  g.advanceTo('declareBlockers');
  g.act(2).declareBlockers([
    { blocker: { name: blocker, seat: 2 }, attacker: { name: BEARS, seat: 1 } },
  ]);
  return g;
};

describe('Lorcan, Warlock Collector (CR 603.2, 404.1, 119.4, 202.3, 110.2a)', () => {
  test('the card is read whole', () => {
    expect(LORCAN.faces[0]?.abilities.length).toBeGreaterThanOrEqual(3);
  });

  test("an opponent's creature dies: Lorcan's controller pays its mana value, takes it, and it is a Warlock", () => {
    const g = attack(SPIDER);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    g.passAll();
    g.act(0).accept();
    g.advanceTo('endOfCombat');
    g.expect.life(0, 38);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived({ name: BEARS, seat: 0 }, { subtypes: ['Bear', 'Warlock'] });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
    g.expect.noObject(BEARS, { zone: 'battlefield', seat: 1 });
  });

  test('declining the payment leaves the card in the graveyard and the life alone', () => {
    const g = attack(SPIDER);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    g.passAll();
    g.act(0).decline();
    g.advanceTo('endOfCombat');
    g.expect.life(0, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('the creatures of two other opponents each trigger it: the creature of the player who blocks counts too', () => {
    const g = attack(BEARS);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    // Two Bears died together: two triggers, ordered by their controller (CR 603.3b).
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).accept();
    g.advanceTo('endOfCombat');
    g.expect.life(0, 36);
  });
});
