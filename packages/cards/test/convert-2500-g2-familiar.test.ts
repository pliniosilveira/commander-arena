// Nine-Lives Familiar: its REAL Oracle text through the grammar with no override, played through applyAction. Eight revival counters when cast; each death returns it with one fewer at the next end step.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const CAT = real('Nine-Lives Familiar');
const BOLT = spell('Bolt', 'This spell deals 3 damage to any target.');
const RAISE = spell('Raise', 'Return target creature card from your graveyard to the battlefield.');
const BEAR = creature('Bear', '');
const CARDS = [CAT, BOLT, RAISE, BEAR];

type Game = ReturnType<typeof table>;
const counters = (g: Game): number => {
  const id = g.state.battlefield.find((i) => zoneNames(g, [i])[0] === CAT.name);
  if (id === undefined) return -1;
  return (g.state.objects[id]?.counters.revival as number | undefined) ?? 0;
};
const toEndStep = (g: Game) => {
  g.advanceTo('end');
  settle(g);
};

function play(seats = 3) {
  return table(
    CARDS,
    (b) => b.seat(0).battlefield('Swamp', 'Swamp', 'Swamp').hand(CAT.name, BOLT.name, RAISE.name),
    seats,
  );
}

describe('Nine-Lives Familiar', () => {
  test('cast, it has eight counters; dead, it returns at the next end step with seven', () => {
    const g = play();
    g.act(0).cast(CAT.name, { pay: true });
    settle(g);
    expect(counters(g)).toBe(8);
    g.act(0).cast(BOLT.name, { targets: [CAT.name], pay: true });
    settle(g);
    expect(counters(g)).toBe(-1);
    toEndStep(g);
    expect(counters(g)).toBe(7);
  });

  test('put onto the battlefield without being cast, it has none and stays dead', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).battlefield('Swamp').hand(RAISE.name, BOLT.name).graveyard(CAT.name),
    );
    g.act(0).cast(RAISE.name, { targets: [CAT.name], pay: true });
    settle(g);
    expect(counters(g)).toBe(0);
    g.act(0).cast(BOLT.name, { targets: [CAT.name], pay: true });
    settle(g);
    toEndStep(g);
    expect(counters(g)).toBe(-1);
  });

  test('with one counter it returns with none', () => {
    const g = table(CARDS, (b) =>
      b
        .seat(0)
        .battlefield(CAT.name, { counters: { revival: 1 } })
        .hand(BOLT.name),
    );
    g.act(0).cast(BOLT.name, { targets: [CAT.name], pay: true });
    settle(g);
    toEndStep(g);
    expect(counters(g)).toBe(0);
  });
});
