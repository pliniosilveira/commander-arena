// Family "All creatures able to block target creature this turn do so." (Taunting Challenge, Alluring Scent, Bloodscent). A SYNTHETIC instant carries the real wording. Pins CR 509.1c (every
// creature able to block it must, as far as the requirements allow) and CR 611.2a, 514.2 (the effect lasts the turn).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TAUNT = parsed(
  'SYNTHETIC Taunt',
  'Instant',
  'All creatures able to block target creature this turn do so.',
  { manaCost: '{1}{G}{G}', colors: ['G'] },
);
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const combat = (cast: boolean) => {
  const g = scenario()
    .define(TAUNT)
    .seat(0)
    .hand(TAUNT.name)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears', { label: 'a0' })
    .battlefield('Forest', 'Forest', 'Forest')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears', { label: 'd0' })
    .battlefield('Grizzly Bears', { label: 'd1' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  if (cast) {
    g.act(0).cast(TAUNT.name, { targets: ['a0'], pay: true });
    g.passAll();
  }
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: 'a0', target: { player: 1 } }]);
  g.advanceTo('declareBlockers');
  return g;
};

describe('all creatures able to block target creature this turn do so', () => {
  test('nearby wordings stay unread', () => {
    for (const text of [
      'All creatures able to block target creature do so.',
      'All creatures able to block target creature until end of turn do so.',
      'All creatures able to block two target creatures this turn do so.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Instant',
        manaCost: '{1}{G}',
        oracleText: text,
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('every creature able to block the target must, so fewer blockers is refused', () => {
    const g = combat(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a0' },
      ]).ok,
    ).toBe(true);
  });

  test('without the spell the defender may decline to block', () => {
    const g = combat(false);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });
});
