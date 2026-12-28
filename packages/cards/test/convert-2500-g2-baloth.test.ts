// Frenzied Baloth: its REAL Oracle text through the grammar with no override, played through applyAction. Combat damage can't be prevented (CR 615.12); noncombat damage still can.
import type { SeatId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const BALOTH = real('Frenzied Baloth');
const FOG = spell('Fog', 'Prevent all combat damage that would be dealt this turn.');
const BOLT = spell('Bolt', 'This spell deals 3 damage to any target.');
const BARRIER = spell(
  'Barrier',
  'Prevent the next 5 damage that would be dealt to any target this turn.',
);
const BEAR = creature('Bear', '', 2, 2);

const life = (g: ReturnType<typeof table>, n: SeatId) => g.state.seats[n]?.life ?? 0;

function attackUnder(extra: boolean): number {
  const g = table([BALOTH, FOG, BEAR], (b) => {
    const s = b.seat(0).battlefield(BEAR.name).hand(FOG.name);
    return extra ? s.battlefield(BALOTH.name) : s;
  });
  g.act(0).cast(FOG.name, { pay: true });
  settle(g);
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
  for (let i = 0; i < 30 && g.state.turn.step !== 'postcombatMain'; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'priority') g.act(d.seat).pass();
    else if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    else break;
  }
  return 40 - life(g, 1);
}

describe('Frenzied Baloth', () => {
  test('a fog prevents combat damage without it', () => {
    expect(attackUnder(false)).toBe(0);
  });

  test('a fog prevents nothing with it on the battlefield', () => {
    expect(attackUnder(true)).toBe(2);
  });

  test('noncombat damage is still prevented', () => {
    const g = table([BALOTH, BOLT, BARRIER], (b) =>
      b.seat(0).battlefield(BALOTH.name).hand(BOLT.name, BARRIER.name),
    );
    g.act(0).cast(BARRIER.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(life(g, 1)).toBe(40);
  });
});
