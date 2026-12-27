// Ranks 2,500 to 3,000, group 5: The Legend of Kyoshi. Real card text from the golden corpus, played through applyAction.
import { describe, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const KYOSHI = real('The Legend of Kyoshi // Avatar Kyoshi');
const BEAR = creature('Bear', 'Trample', 2, 2, '{G}');

const forests = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'];

describe('The Legend of Kyoshi', () => {
  test('chapter II earthbends a land by the cards in hand and makes it an Island too', () => {
    const g = table([KYOSHI, BEAR], (s) =>
      s
        .seat(0)
        .hand(KYOSHI.name, BEAR.name)
        .battlefield(...forests),
    );
    g.act(0).cast(KYOSHI.name, { pay: true });
    settle(g);
    do g.advanceTo('draw', { turn: 'next' });
    while (g.state.turn.activeSeat !== 0);
    for (let i = 0; i < 9 && g.state.pending?.kind === 'priority'; i += 1) {
      g.act(g.state.pending.seat).pass();
    }
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`unexpected ${d?.kind}`);
    g.act(0).chooseTargets({ name: 'Forest', zone: 'battlefield', nth: 0 });
    const inHand = g.state.seats[0]?.hand.length ?? 0;
    settle(g);
    const land = { name: 'Forest', zone: 'battlefield' as const, nth: 0 };
    g.expect.derived(land, { types: ['land', 'creature'], subtypes: ['Forest', 'Island'] });
    g.expect.pt(land, inHand, inHand);
    // Chapter III: the Saga comes back transformed; the earthbent land keeps being an Island.
    do g.advanceTo('draw', { turn: 'next' });
    while (g.state.turn.activeSeat !== 0);
    g.advanceTo('beginningOfCombat');
    g.expect.derived('Avatar Kyoshi', { types: ['creature'] });
    g.expect.derived(land, { subtypes: ['Forest', 'Island'] });
    g.expect.invariants();
  });
});
