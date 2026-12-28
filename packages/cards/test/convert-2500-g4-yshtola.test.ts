// Y'shtola Rhul: her REAL Oracle text through the grammar with no override, played through applyAction. A flicker at my end step and, in the first end step of the turn, one more end step (CR 500.9, 513.1).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const YSHTOLA = real("Y'shtola Rhul");
const BEAR = creature('Bear', '', 2, 2);
const DRAWER = creature('Drawer', 'At the beginning of each end step, draw a card.');

describe("Y'shtola Rhul", () => {
  test.each([3, 4])('%i seats: two end steps, the flicker twice, then the next turn', (seats) => {
    const g = table(
      [YSHTOLA, BEAR, DRAWER],
      (b) => b.seat(0).battlefield(YSHTOLA.name, BEAR.name).seat(1).battlefield(DRAWER.name),
      seats,
    );
    const bear = () =>
      g.state.battlefield.find((id) => {
        const card = g.state.objects[id]?.card;
        return (
          card != null &&
          g.state.definitions[g.state.cards[card]?.definition ?? -1]?.faces[0]?.name === BEAR.name
        );
      });
    let ends = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 200 && g.state.turn.number === 3; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'targets') {
        ends += 1;
        seen.add(bear() ?? '');
        g.act(0).chooseTargets(BEAR.name);
      } else if (d?.kind === 'orderTriggers')
        g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
      else if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareAttackers') g.act(d.seat).declareAttackers([]);
      else throw new Error(`unexpected ${d?.kind}`);
    }
    expect(ends).toBe(2);
    expect(seen.size).toBe(2);
    expect(g.state.turn.number).toBe(4);
    // The other permanent's "each end step" drew once in each of the two.
    expect(g.state.seats[1]?.hand.length).toBeGreaterThanOrEqual(2);
  });

  test('an illegal target as it resolves adds no end step', () => {
    const KILL = spell('Kill', 'Destroy target creature.');
    const g = table([YSHTOLA, BEAR, KILL], (b) =>
      b.seat(0).battlefield(YSHTOLA.name, BEAR.name).hand(KILL.name),
    );
    g.advanceTo('postcombatMain');
    g.advanceTo('end');
    g.act(0).chooseTargets(BEAR.name);
    g.act(0).cast(KILL.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(g.state.turn.extraEndSteps).toBeUndefined();
  });
});
