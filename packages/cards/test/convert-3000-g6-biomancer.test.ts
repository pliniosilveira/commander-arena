// Ranks 2,500 to 3,000, group 6: Biomancer's Familiar. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const FAMILIAR = real("Biomancer's Familiar");
const ADAPTER = creature('Adapter', '{4}: Adapt 2.', 2, 2, '{1}{G}');

const board = () =>
  table([FAMILIAR, ADAPTER], (s) =>
    s
      .seat(0)
      .battlefield(FAMILIAR.name, ADAPTER.name, ...Array.from({ length: 10 }, () => 'Forest')),
  );

const adapt = (g: ReturnType<typeof board>) => {
  g.act(0).activate(ADAPTER.name, { pay: true });
  settle(g);
};

describe("Biomancer's Familiar", () => {
  test('adapting counts for nothing with a +1/+1 counter, unless the Familiar freed it, once', () => {
    const g = board();
    adapt(g);
    g.expect.counters(ADAPTER.name, { '+1/+1': 2 });
    adapt(g);
    g.expect.counters(ADAPTER.name, { '+1/+1': 2 });
    g.act(0).activate(FAMILIAR.name, { targets: [ADAPTER.name], pay: true });
    settle(g);
    g.expect.counters(ADAPTER.name, { '+1/+1': 2 });
    adapt(g);
    g.expect.counters(ADAPTER.name, { '+1/+1': 4 });
    adapt(g);
    g.expect.counters(ADAPTER.name, { '+1/+1': 4 });
    g.expect.invariants();
  });

  test("the ability costs {2} less (the Familiar's first ability)", () => {
    const g = board();
    adapt(g);
    const untapped = g.state.battlefield.filter((id) => !g.state.objects[id]?.tapped).length;
    // Ten Forests, the Familiar and the adapter; {4} less {2} taps two Forests.
    expect(untapped).toBe(10);
  });
});
