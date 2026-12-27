// Generous Plunderer: its REAL Oracle text through the grammar with no override, played through applyAction. The reflexive ability targets an opponent as it goes on the stack (CR 603.12); the attack damages the defending player by their artifacts.
import type { SeatId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { made, real, settle, table } from './convert-2500-g2-helpers';

const PLUNDERER = real('Generous Plunderer');
const TRINKET = made({
  name: 'SYNTHETIC Trinket',
  manaCost: '{0}',
  typeLine: 'Artifact',
  oracleText: '',
});

const tokens = (g: ReturnType<typeof table>, seat: SeatId) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.card === null && o.controller === seat,
  );

/** Passes to the upkeep of seat 0's next turn and resolves what is on the stack up to the question. */
function upkeep(seats: number) {
  const g = table([PLUNDERER], (b) => b.seat(0).battlefield(PLUNDERER.name), seats);
  g.advanceTo('upkeep', { turn: 3 + seats });
  return g;
}

describe('Generous Plunderer', () => {
  test.each([3, 4])(
    '%i seats: accept the Treasure, then an opponent is targeted and gets a tapped one',
    (seats) => {
      const g = upkeep(seats);
      g.act(0).pass();
      for (let i = 1; i < seats; i += 1) g.act(i as SeatId).pass();
      g.act(0).accept();
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected a target choice, got ${d?.kind}`);
      g.act(0).chooseTargets({ player: 2 });
      settle(g);
      expect(tokens(g, 0)).toHaveLength(1);
      expect(tokens(g, 0)[0]?.tapped).toBe(false);
      expect(tokens(g, 2)).toHaveLength(1);
      expect(tokens(g, 2)[0]?.tapped).toBe(true);
      expect(tokens(g, 1)).toHaveLength(0);
    },
  );

  test('declining creates nothing and targets nobody', () => {
    const g = upkeep(3);
    for (const s of [0, 1, 2] as const) g.act(s).pass();
    g.act(0).decline();
    settle(g);
    expect(tokens(g, 0)).toHaveLength(0);
    expect(tokens(g, 1)).toHaveLength(0);
  });

  test('the attack damages the defending player for the artifacts they control, no one else', () => {
    const g = table([PLUNDERER, TRINKET], (b) =>
      b
        .seat(0)
        .battlefield(PLUNDERER.name)
        .seat(1)
        .battlefield(TRINKET.name, TRINKET.name)
        .seat(2)
        .battlefield(TRINKET.name),
    );
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: PLUNDERER.name, target: { player: 1 } }]);
    settle(g);
    expect(g.state.seats[1]?.life).toBe(38);
    expect(g.state.seats[2]?.life).toBe(40);
  });
});
