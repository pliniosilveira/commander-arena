// Legends' Legacy deck (issue 165), group G3: Odric, Lunarch Marshal ("At the beginning of each combat, creatures you control gain first strike until end of turn if a creature you control has
// first strike. The same is true for flying, deathtouch, ...", CR 702, 613.1f, 611.2a, 611.2c, 608.2c), the real card read through the grammar with no override.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const body = (name: string, text: string) =>
  parsed(name, 'Creature — Bear', text, { manaCost: '{1}', power: '2', toughness: '2' });

describe('Odric, Lunarch Marshal', () => {
  const ODRIC = real('Odric, Lunarch Marshal');
  const FLIER = body('SYNTHETIC Odric Flier', 'Flying, haste');
  const BITER = body('SYNTHETIC Odric Biter', 'Deathtouch');
  const BEAR = body('SYNTHETIC Odric Bear', '');
  const FOE = body('SYNTHETIC Odric Foe', 'Lifelink');

  const build = (active: 0 | 1 = 0, seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(ODRIC)
      .define(FLIER)
      .define(BITER)
      .define(BEAR)
      .define(FOE)
      .seat(0)
      .library(...FILLER)
      .battlefield(ODRIC.name, FLIER.name, BITER.name, BEAR.name);
    b.seat(1)
      .library(...FILLER)
      .battlefield(FOE.name);
    if (seats === 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield(BEAR.name);
    return b.at('precombatMain', { active, turn: 3 }).build();
  };

  test('each creature you control gains each keyword one of them has, and no other (CR 611.2c)', () => {
    const g = build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    for (const name of [ODRIC.name, FLIER.name, BITER.name, BEAR.name]) {
      g.expect.derived(name, {
        keywords: ['flying', 'haste', 'deathtouch'],
      });
    }
    // The opponent's creature keeps what it has.
    g.expect.derived(FOE.name, { keywords: ['lifelink'] });
    g.expect.invariants();
  });

  test('the keywords are gone after the turn ends (until end of turn)', () => {
    const g = build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.advanceTo('end');
    g.expect.derived(BEAR.name, { keywords: ['flying', 'haste', 'deathtouch'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(BEAR.name, { keywords: [] });
  });

  test('it also triggers at the beginning of combat on an opponent’s turn, giving only the keywords its controller’s creatures have', () => {
    const g = build(1);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(BEAR.name, { keywords: ['flying', 'haste', 'deathtouch'] });
    g.expect.derived(FOE.name, { keywords: ['lifelink'] });
  });

  test('with no creature that has the keyword, none is given: Odric alone gives nothing', () => {
    const g = scenario()
      .define(ODRIC)
      .define(BEAR)
      .seat(0)
      .library(...FILLER)
      .battlefield(ODRIC.name, BEAR.name)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(BEAR.name, { keywords: [] });
  });
});
