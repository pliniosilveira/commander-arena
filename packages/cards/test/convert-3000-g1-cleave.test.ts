// Ranks 2,500 to 3,000, group 1: cleave (CR 702.148a). Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, settle, table, zoneNames } from './convert-2500-g2-helpers';

const WASH = real('Wash Away');
const BOLT = made({
  name: 'SYNTHETIC Bolt',
  manaCost: '{R}',
  typeLine: 'Instant',
  oracleText: 'SYNTHETIC Bolt deals 3 damage to target player or planeswalker.\nFlashback {R}',
});

const board = (zone: 'hand' | 'graveyard', islands: number) =>
  table(
    [WASH, BOLT],
    (b) => {
      const s = b
        .seat(0)
        .hand(WASH.name)
        .battlefield(...Array.from({ length: islands }, () => 'Island'))
        .seat(1)
        .battlefield('Mountain');
      return zone === 'hand' ? s.hand(BOLT.name) : s.graveyard(BOLT.name);
    },
    3,
    1,
  );

/** Seat 1 casts the Bolt at seat 2 and passes; seat 2 passes, so seat 0 has priority. */
function bolted(zone: 'hand' | 'graveyard', islands: number) {
  const g = board(zone, islands);
  g.act(1).cast(BOLT.name, {
    targets: [{ player: 2 }],
    pay: true,
    ...(zone === 'graveyard' ? { alternative: 'flashback' as const } : {}),
  });
  g.act(1).pass();
  g.act(2).pass();
  return g;
}

const countered = (g: ReturnType<typeof bolted>) => {
  settle(g);
  g.expect.life(2, 40);
  return [...(g.state.seats[1]?.graveyard ?? []), ...g.state.exile];
};

describe('Wash Away', () => {
  test('for {U} it cannot target a spell cast from a hand', () => {
    const g = bolted('hand', 1);
    expect(() => g.act(0).cast(WASH.name, { targets: [BOLT.name], pay: true })).toThrow();
  });

  test('cast for its cleave cost it counters any spell', () => {
    const g = bolted('hand', 3);
    g.act(0).cast(WASH.name, { alternative: 'cleave', targets: [BOLT.name], pay: true });
    expect(zoneNames(g, countered(g))).toContain(BOLT.name);
    g.expect.invariants();
  });

  test('for {U} it counters a spell cast with flashback', () => {
    const g = bolted('graveyard', 1);
    g.act(0).cast(WASH.name, { targets: [BOLT.name], pay: true });
    expect(zoneNames(g, countered(g))).toContain(BOLT.name);
  });

  test('the cleave cost is offered only when it can be paid', () => {
    const g = bolted('hand', 2);
    expect(() =>
      g.act(0).cast(WASH.name, { alternative: 'cleave', targets: [BOLT.name], pay: true }),
    ).toThrow();
  });
});
