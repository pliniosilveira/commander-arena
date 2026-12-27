// Ranks 2,500 to 3,000, group 5: Ultima, Origin of Oblivion. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { real, settle, table } from './convert-2500-g2-helpers';

const ULTIMA = real('Ultima, Origin of Oblivion');

describe('Ultima, Origin of Oblivion', () => {
  test('the blighted land loses its types and abilities and taps for {C}, doubled when you tap your own', () => {
    const g = table([ULTIMA], (s) => s.seat(0).battlefield(ULTIMA.name, 'Forest'));
    g.advanceTo('declareAttackers');
    g.act(0).attack(ULTIMA.name, { player: 1 });
    const d = g.state.pending;
    if (d?.kind === 'targets') g.act(d.seat).targets(['Forest']);
    settle(g);
    g.expect.derived('Forest', { subtypes: [] });
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, { C: 2 });
    g.expect.invariants();
  });
});
