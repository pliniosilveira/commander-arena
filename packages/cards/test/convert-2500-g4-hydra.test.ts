// Hydra's Growth: its REAL Oracle text through the grammar with no override, played through applyAction. The counters on the enchanted creature double at its controller's upkeep (CR 701.10, 122.6).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const GROWTH = real("Hydra's Growth");
const BEAR = creature('Bear', '', 2, 2);

const KILL = spell('Kill', 'Destroy target enchantment.', '{0}');

const counters = (g: ReturnType<typeof table>) =>
  Object.values(g.state.objects).find(
    (o) =>
      o.zone === 'battlefield' &&
      g.state.definitions[g.state.cards[o.card ?? 'c0']?.definition ?? -1]?.faces[0]?.name ===
        BEAR.name,
  )?.counters['+1/+1'] ?? 0;

function cast(seats: number) {
  const g = table(
    [GROWTH, BEAR],
    (b) => b.seat(0).battlefield(BEAR.name, 'Forest', 'Forest', 'Forest').hand(GROWTH.name),
    seats,
  );
  g.act(0).cast(GROWTH.name, { targets: [BEAR.name], pay: true });
  settle(g);
  return g;
}

describe("Hydra's Growth", () => {
  test.each([3, 4])(
    '%i seats: one counter on entry, doubled at each of my upkeeps only',
    (seats) => {
      const g = cast(seats);
      expect(counters(g)).toBe(1);
      g.advanceTo('upkeep', { turn: 3 + seats });
      settle(g);
      expect(counters(g)).toBe(2);
      g.advanceTo('upkeep', { turn: 3 + 2 * seats });
      settle(g);
      expect(counters(g)).toBe(4);
    },
  );

  test('the Aura gone before the entry ability resolves: the creature it enchanted gets the counter', () => {
    const g = table([GROWTH, BEAR, KILL], (b) =>
      b.seat(0).battlefield(BEAR.name, 'Forest', 'Forest', 'Forest').hand(GROWTH.name, KILL.name),
    );
    g.act(0).cast(GROWTH.name, { targets: [BEAR.name], pay: true });
    for (const seat of [0, 1, 2] as const) g.act(seat).pass();
    g.act(0).cast(KILL.name, { targets: [GROWTH.name], pay: true });
    settle(g);
    expect(counters(g)).toBe(1);
  });
});
