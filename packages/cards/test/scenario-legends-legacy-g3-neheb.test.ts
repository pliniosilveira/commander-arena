// Legends' Legacy deck (issue 165), group G3: Neheb, Dreadhorde Champion ("you may discard any number of cards. If you do, draw that many cards and add that much {R}. Until end of turn,
// you don't lose this mana as steps and phases end", CR 701.9, 121.1, 106.1, 106.4, 500.5, 608.2c), the real card read through the grammar with no override.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('Neheb, Dreadhorde Champion', () => {
  const NEHEB = real('Neheb, Dreadhorde Champion');
  const SPELL = parsed('SYNTHETIC Neheb Feast', 'Sorcery', 'You gain 3 life.', {
    manaCost: '{R}{R}',
    colors: ['R'],
  });

  const build = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(NEHEB)
      .define(SPELL)
      .seat(0)
      .library(...FILLER)
      .hand('Plains', { count: 3 })
      .hand(SPELL.name)
      .battlefield(NEHEB.name);
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('discard two: draw two, add {R}{R}, and the mana is still there in the second main phase (CR 106.4, 500.5)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NEHEB.name);
    g.passAll();
    g.passAll();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Plains[0]', 'Plains[1]');
    g.expect.zone('Plains', 'graveyard', { seat: 0, count: 2 });
    // 4 cards in hand, 2 discarded, 2 drawn.
    g.expect.handSize(0, 4);
    g.expect.pool(0, 'RR');
    g.advanceTo('postcombatMain');
    g.expect.pool(0, 'RR');
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.pool(0, '');
    g.expect.invariants();
  });

  test('discard none: nothing is drawn and no mana is added', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NEHEB.name);
    g.passAll();
    g.passAll();
    g.passAll();
    g.act(0).chooseCards();
    g.expect.handSize(0, 4);
    g.expect.pool(0, '');
  });

  test('a combat damage to a player at a table of three triggers it the same way', () => {
    const g = build(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(NEHEB.name, { player: 2 });
    g.passAll();
    g.passAll();
    g.passAll();
    g.act(0).chooseCards('Plains[0]', 'Plains[1]', 'Plains[2]');
    g.expect.pool(0, 'RRR');
    g.expect.life(2, 35);
  });
});
