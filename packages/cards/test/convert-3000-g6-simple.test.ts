// Ranks 2,500 to 3,000, group 6: Debt to the Deathless, Jumbo Cactuar and Price of Progress. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, settle, table } from './convert-2500-g2-helpers';

const DEBT = real('Debt to the Deathless');
const CACTUAR = real('Jumbo Cactuar');

describe('Debt to the Deathless', () => {
  test('each opponent loses twice X and the caster gains all the life lost', () => {
    const g = table([DEBT], (s) =>
      s
        .seat(0)
        .hand(DEBT.name)
        .battlefield('Plains', 'Plains', 'Swamp', 'Swamp', 'Plains', 'Plains', 'Plains')
        .seat(2)
        .life(4),
    );
    g.act(0).cast(DEBT.name, { x: 3, pay: true });
    settle(g);
    g.expect.life(1, 34);
    // Seat 2 had 4 life and loses 6: the life lost is what it lost (CR 119.3), all 6.
    g.expect.life(2, -2);
    g.expect.life(0, 52);
  });
});

describe('Jumbo Cactuar', () => {
  test('gets +9999/+0 until end of turn when it attacks', () => {
    const g = table([CACTUAR], (s) => s.seat(0).battlefield(CACTUAR.name));
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    for (let i = 0; i < 6 && g.state.pending?.kind !== 'declareAttackers'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
    }
    g.act(0).attack(CACTUAR.name, { player: 1 });
    settle(g);
    g.expect.pt(CACTUAR.name, 10000, 7);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });
});

const PRICE = real('Price of Progress');
const PLACE = made({
  name: 'SYNTHETIC Nonbasic Place',
  typeLine: 'Land',
  oracleText: '{T}: Add {C}.',
});

describe('Price of Progress', () => {
  test('deals each player, the caster included, twice their nonbasic lands', () => {
    const g = table([PRICE, PLACE], (s) =>
      s
        .seat(0)
        .hand(PRICE.name)
        .battlefield('Mountain', 'Mountain', PLACE.name)
        .seat(1)
        .battlefield(PLACE.name, PLACE.name, PLACE.name, 'Plains'),
    );
    g.act(0).cast(PRICE.name, { pay: true });
    settle(g);
    g.expect.life(0, 38);
    g.expect.life(1, 34);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});
