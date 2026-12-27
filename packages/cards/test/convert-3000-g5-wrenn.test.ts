// Ranks 2,500 to 3,000, group 5: Wrenn and Realmbreaker. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const WRENN = real('Wrenn and Realmbreaker');
const BEAR = creature('Bear', 'Trample', 2, 2, '{G}');
const BOLT = spell('Zap', 'Draw a card.', '{G}');

const loyalty = (n: number) => ({ counters: { loyalty: n } });

describe('Wrenn and Realmbreaker', () => {
  test('+1 makes your land a 3/3 Elemental with its keywords until your next turn', () => {
    const g = table([WRENN], (s) => s.seat(0).battlefield(WRENN.name, 'Forest'));
    g.act(0).activate(WRENN.name, { ability: 1 }).targets(['Forest']);
    settle(g);
    g.expect.pt('Forest', 3, 3);
    g.expect.derived('Forest', {
      types: ['land', 'creature'],
      subtypes: ['Forest', 'Elemental'],
      keywords: ['vigilance', 'hexproof', 'haste'],
    });
    g.expect.invariants();
  });

  test('−7 gives an emblem: lands played and permanent spells cast from your graveyard, not others', () => {
    const g = table([WRENN, BEAR, BOLT], (s) =>
      s
        .seat(0)
        .battlefield(WRENN.name, loyalty(7))
        .battlefield('Forest', 'Forest')
        .graveyard('Island', BEAR.name, BOLT.name),
    );
    g.act(0).activate(WRENN.name, { ability: 3 });
    settle(g);
    expect(() => g.act(0).cast(BOLT.name, { pay: true })).toThrow();
    g.act(0).playLand('Island');
    g.expect.zone('Island', 'battlefield');
    g.act(0).cast(BEAR.name, { pay: true });
    settle(g);
    g.expect.zone(BEAR.name, 'battlefield');
    g.expect.invariants();
  });
});
