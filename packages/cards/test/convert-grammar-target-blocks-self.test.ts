// Family "{G}: Target creature blocks ~ this turn if able." (Sisters of Stone Death, Torchling, Tangle Angler, Maraleaf Rider). A SYNTHETIC creature carries the real wording. Pins CR 509.1c
// (a requirement on the blocker, obeyed as far as it can be) and CR 611.2a (the effect lasts the turn).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const BAIT = parsed(
  'SYNTHETIC Bait',
  'Creature — Beast',
  '{G}: Target creature blocks ~ this turn if able.',
  { manaCost: '{1}{G}', colors: ['G'], power: '2', toughness: '2' },
);
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');

function combat(activate: boolean) {
  const g = scenario()
    .define(BAIT)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(BAIT.name, { label: 'bait' })
    .battlefield('Forest')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears', { label: 'd0' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  if (activate) {
    g.act(0).activate(BAIT.name, { targets: ['d0'], pay: true });
    g.passAll();
  }
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: 'bait', target: { player: 1 } }]);
  g.advanceTo('declareBlockers');
  return g;
}

describe('target creature blocks ~ this turn if able', () => {
  test('nearby wordings stay unread', () => {
    for (const text of [
      '{G}: Target creature blocks ~ this combat if able.',
      '{G}: Target creature blocks ~ if able.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Creature — Beast',
        manaCost: '{1}{G}',
        oracleText: text,
        power: '2',
        toughness: '2',
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('the target must block the creature, so no block is refused', () => {
    const g = combat(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'bait' }]).ok).toBe(true);
  });

  test('without the ability the defender may decline to block', () => {
    const g = combat(false);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });
});
