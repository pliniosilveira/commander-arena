// "At the beginning of your end step, create X 1/1 white Spirit creature tokens with flying, where X is the number of opponents who control more lands than you" (deck support issue 178;
// CR 102.2, 109.4, 608.2c, 513.1): the opponents are counted when the ability resolves. The card name is SYNTHETIC; the Oracle text is the real wording of the ability.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const priest = parsed(
  'SYNTHETIC Parsed Land Priest',
  'Creature — Human Cleric',
  'At the beginning of your end step, create X 1/1 white Spirit creature tokens with flying, where X is the number of opponents who control more lands than you.',
  { manaCost: '{2}{W}', power: '2', toughness: '3', colors: ['W'] },
);

const LIBRARY = Array.from({ length: 20 }, () => 'Island');

const build = (lands: readonly [number, number, number]) =>
  scenario({ seats: 3 })
    .define(priest)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(priest.name)
    .battlefield('Plains', { count: lands[0] })
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Island', { count: lands[1] })
    .seat(2)
    .library(...LIBRARY)
    .battlefield('Island', { count: lands[2] })
    .at('precombatMain', { active: 0 })
    .build();

describe('playing it with 3 seats', () => {
  test('makes a Spirit for each opponent with more lands', () => {
    const g = build([2, 3, 4]);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Spirit', 'battlefield', { seat: 0, count: 2 });
  });

  test('counts only the opponents with more lands, not the ones with as many or fewer', () => {
    const g = build([2, 3, 2]);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Spirit', 'battlefield', { seat: 0, count: 1 });
  });

  test('makes nothing when no opponent has more lands', () => {
    const g = build([3, 3, 1]);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Spirit', 'battlefield', { seat: 0, count: 0 });
  });
});
