import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of Meekstone, Back to Basics and Choke (CR 502.3: the untap step; CR 611.3a: a static ability of a permanent).
describe('a group of permanents that does not untap', () => {
  it('reads "Creatures with power 3 or greater don\'t untap during their controllers\' untap steps."', () => {
    const card = parsed(
      'Meekstone',
      'Artifact',
      "Creatures with power 3 or greater don't untap during their controllers' untap steps.",
      { manaCost: '{1}' },
    );
    const text = JSON.stringify(card);
    expect(text).toContain('"doesntUntap"');
    expect(text).toContain('"restriction"');
  });
  it('reads "Nonbasic lands don\'t untap during their controllers\' untap steps."', () => {
    const card = parsed(
      'Back to Basics',
      'Enchantment',
      "Nonbasic lands don't untap during their controllers' untap steps.",
      { manaCost: '{2}{U}' },
    );
    expect(JSON.stringify(card)).toContain('"doesntUntap"');
  });
});

// Played through applyAction: a SYNTHETIC enchantment carrying Meekstone's real wording keeps a tapped creature of power 3 or more tapped through its controller's untap step (CR 502.3).
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const STONE = parsed(
  'SYNTHETIC Stone',
  'Enchantment',
  "Creatures with power 3 or greater don't untap during their controllers' untap steps.",
  { manaCost: '{1}' },
);

describe('the group restriction in play (CR 502.3)', () => {
  test('a creature the group names stays tapped, one it does not name untaps', () => {
    const g = scenario({ seats: 2 })
      .define(STONE)
      .seat(0)
      .library(...FILLER)
      .battlefield(STONE.name)
      .battlefield('Grizzly Bears', { tapped: true })
      .battlefield('Serra Angel', { tapped: true })
      .seat(1)
      .library(...FILLER)
      .at('end', { active: 1, turn: 4 })
      .build();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.tapped('Grizzly Bears', false);
    g.expect.tapped('Serra Angel', true);
  });
});
