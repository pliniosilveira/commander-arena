// The Tricky Terrain deck (issue 117), miscellaneous group, Rampant Frogantua: "This creature gets +10/+10 for each player who has lost the game." and "Whenever this creature deals combat
// damage to a player, you may mill that many cards. Put any number of land cards from among them onto the battlefield tapped." Read from the real card of the golden corpus and played
// through applyAction in four-seat games (CR 104.3, 800.4a, 613.4c, 611.3a, 510.2, 701.17a, 608.2c, 608.2d, 110.2a, 400.7j).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const FROG = real('Rampant Frogantua');
const NAME = FROG.name;
const FILLER = Array.from({ length: 30 }, () => 'Island');

/** Four seats; the seats in `dead` are at 0 life, so the engine's state-based actions make them lose the game (CR 104.3b, 704.5a). */
const table = (library: readonly string[] = FILLER, dead: readonly number[] = []) => {
  const b = scenario({ seats: 4 })
    .define(FROG)
    .seat(0)
    .library(...library)
    .battlefield(NAME, { label: 'frog' });
  for (const seat of [1, 2, 3]) {
    b.seat(seat).library(...FILLER);
    if (dead.includes(seat)) b.life(0);
  }
  return b;
};

describe('Rampant Frogantua: +10/+10 for each player who has lost the game', () => {
  test('3/3 while nobody has lost', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.expect.pt('frog', 3, 3);
  });

  test('one player who lost makes it 13/13, two make it 23/23 (CR 104.3, 800.4a)', () => {
    const one = table(FILLER, [1]).at('precombatMain', { active: 0 }).build();
    one.act(0).pass();
    one.expect.hasLost(1);
    one.expect.pt('frog', 13, 13);
    const two = table(FILLER, [1, 2]).at('precombatMain', { active: 0 }).build();
    two.act(0).pass();
    two.expect.pt('frog', 23, 23);
    two.expect.invariants();
  });

  test('the count does not depend on which opponent lost', () => {
    const g = table(FILLER, [3]).at('precombatMain', { active: 0 }).build();
    g.act(0).pass();
    g.expect.pt('frog', 13, 13);
  });
});

describe('Rampant Frogantua: mill that many cards, then put lands from among them onto the battlefield tapped', () => {
  const LIBRARY = ['Forest', 'Swamp', 'Grizzly Bears', 'Mountain', 'Plains', ...FILLER];

  const attacked = (target: 1 | 2 | 3 = 1) => {
    const g = table(LIBRARY).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['frog'], { player: target });
    g.passAll();
    g.passAll();
    g.passAll();
    return g;
  };

  test('combat damage of 3 mills three cards and the lands among them may be put onto the battlefield tapped', () => {
    const g = attacked();
    g.act(0).accept();
    // The three milled cards are Forest, Island and Grizzly Bears: both lands are chosen.
    g.act(0).chooseCards('Forest', 'Swamp');
    g.expect.zone('Forest', 'battlefield');
    g.expect.zone('Swamp', 'battlefield');
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.expect.zone('Mountain', 'library');
    g.expect.tapped('Forest', true);
    g.expect.tapped('Swamp', true);
    g.expect.invariants();
  });

  test('any number: none, or only some of the lands', () => {
    const g = attacked();
    g.act(0).accept();
    g.act(0).chooseCards('Forest');
    g.expect.zone('Forest', 'battlefield');
    g.expect.zone('Swamp', 'graveyard');
  });

  test('declining the mill mills and puts nothing', () => {
    const g = attacked();
    g.act(0).decline();
    g.expect.zone('Forest', 'library');
  });

  test('it works for combat damage to any of three opponents', () => {
    const g = attacked(3);
    g.act(0).accept();
    g.act(0).chooseCards('Forest', 'Swamp');
    g.expect.zone('Swamp', 'battlefield');
  });

  test('a larger creature mills more: with one player lost, 13 damage mills 13 cards', () => {
    // The 13th card from the top is a Plains and the 14th a Mountain: exactly thirteen cards are milled.
    const deep = [
      'Forest',
      ...Array.from({ length: 11 }, () => 'Island'),
      'Plains',
      'Mountain',
      ...FILLER,
    ];
    const g = table(deep, [1]).at('precombatMain', { active: 0 }).build();
    g.act(0).pass();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['frog'], { player: 2 });
    g.passAll();
    g.passAll();
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('Forest', 'Plains');
    g.expect.zone('Plains', 'battlefield');
    g.expect.zone('Forest', 'battlefield');
    g.expect.zone('Mountain', 'library');
  });
});
