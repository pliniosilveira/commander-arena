// Ranks 2,500 to 3,000, group 6: Echoing Deeps. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, table } from './convert-2500-g2-helpers';

const DEEPS = real('Echoing Deeps');
const TEMPLE = made({
  name: 'SYNTHETIC Temple',
  typeLine: 'Land',
  oracleText: 'When ~ enters, you gain 3 life.\n{T}: Add {G}.',
});

const board = () =>
  table([DEEPS, TEMPLE], (s) => s.seat(0).hand(DEEPS.name).seat(2).graveyard(TEMPLE.name));

const play = (g: ReturnType<typeof board>) => g.act(0).playLand(DEEPS.name);

describe('Echoing Deeps', () => {
  test('it may enter tapped as a copy of a land card in any graveyard, a Cave as well', () => {
    const g = board();
    play(g);
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents({ name: TEMPLE.name, zone: 'graveyard', seat: 2 });
    for (let i = 0; i < 4 && g.state.stack.length > 0; i += 1)
      if (g.state.pending?.kind === 'priority') g.act(g.state.pending.seat).pass();
    const copy = { name: TEMPLE.name, zone: 'battlefield' } as const;
    g.expect.tapped(copy, true);
    g.expect.derived(copy, { types: ['land'], subtypes: ['Cave'] });
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('copying nothing, it enters untapped as itself', () => {
    const g = board();
    play(g);
    g.act(0).choosePermanents();
    g.expect.tapped(DEEPS.name, false);
    g.expect.derived(DEEPS.name, { types: ['land'], subtypes: ['Cave'] });
    g.expect.life(0, 40);
  });
});
