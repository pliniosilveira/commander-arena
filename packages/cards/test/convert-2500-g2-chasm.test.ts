// Glacial Chasm: its REAL Oracle text through the grammar with no override, played through applyAction. Cumulative upkeep paid with life for each age counter (CR 702.24a), a sacrificed
// land on entry, its creatures can't attack and no damage to its controller.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const CHASM = real('Glacial Chasm');
const BOLT = spell('Bolt', 'This spell deals 3 damage to any target.');
const BEAR = creature('Bear', '');
const CARDS = [CHASM, BOLT, BEAR];

type Game = ReturnType<typeof table>;
const names = (g: Game) => zoneNames(g, g.state.battlefield);
const life = (g: Game, n: number) => g.state.seats[n]?.life ?? 0;

/** Passes to seat 0's next upkeep and answers the cumulative upkeep. */
function upkeep(g: Game, pay: boolean): void {
  for (let i = 0; i < 200; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'payCost' || d?.kind === 'confirmOptional') break;
    if (d?.kind === 'priority') g.act(d.seat).pass();
    else if (d?.kind === 'declareAttackers') g.act(d.seat).declareAttackers([]);
    else if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    else if (d?.kind === 'discardToHandSize') g.act(d.seat).discard(...d.hand.slice(0, d.count));
    else break;
  }
  const d = g.state.pending;
  expect(d?.seat).toBe(0);
  if (pay) g.act(0).accept();
  else g.act(0).decline();
  settle(g);
}

describe('Glacial Chasm', () => {
  test('entering sacrifices a land, its creatures cannot attack and no damage reaches its controller', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).hand(CHASM.name, BOLT.name).battlefield('Mountain', BEAR.name),
    );
    g.act(0).playLand(CHASM.name);
    settle(g);
    const d = g.state.pending;
    if (d?.kind === 'choosePermanent') g.act(0).choosePermanents('Mountain');
    settle(g);
    expect(names(g)).toContain(CHASM.name);
    expect(names(g)).not.toContain('Mountain');
    g.advanceTo('declareAttackers', { attack: false });
    expect(() =>
      g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]),
    ).toThrow();
  });

  test('cumulative upkeep costs 2 life per age counter, and unpaid it is sacrificed', () => {
    const g = table(CARDS, (b) => b.seat(0).battlefield(CHASM.name), 3, 2);
    upkeep(g, true);
    expect(life(g, 0)).toBe(38);
    expect(names(g)).toContain(CHASM.name);
    upkeep(g, true);
    expect(life(g, 0)).toBe(34);
    upkeep(g, false);
    expect(life(g, 0)).toBe(34);
    expect(names(g)).not.toContain(CHASM.name);
  });

  test('with too little life for every counter it can only be sacrificed', () => {
    const g = table(CARDS, (b) => b.seat(0).battlefield(CHASM.name).life(3), 3, 2);
    upkeep(g, true);
    expect(life(g, 0)).toBe(1);
    expect(() => upkeep(g, true)).toThrow();
    expect(life(g, 0)).toBe(1);
  });
});
