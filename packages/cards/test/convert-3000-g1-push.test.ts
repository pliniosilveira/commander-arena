// Ranks 2,500 to 3,000, group 1: Fatal Push. Real card text from the golden corpus, played through applyAction.
import { describe, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const PUSH = real('Fatal Push');
const TWO = creature('Two', '', 2, 2, '{1}{G}');
const FOUR = creature('Four', '', 4, 4, '{3}{G}');
const FIVE = creature('Five', '', 5, 5, '{4}{G}');
const TREAT = creature('Treat', 'Sacrifice this creature: Draw a card.', 1, 1);

const board = (mine: string[]) =>
  table([PUSH, TWO, FOUR, FIVE, TREAT], (s) =>
    s
      .seat(0)
      .hand(PUSH.name)
      .battlefield('Swamp', ...mine)
      .seat(2)
      .battlefield(TWO.name, FOUR.name, FIVE.name),
  );

const push = (g: ReturnType<typeof board>, at: string) => {
  g.act(0).cast(PUSH.name, { targets: [at], pay: true });
  settle(g);
};

describe('Fatal Push', () => {
  test('destroys a creature with mana value 2 or less without revolt', () => {
    const g = board([]);
    push(g, TWO.name);
    g.expect.zone(TWO.name, 'graveyard');
    g.expect.invariants();
  });

  test('may target a bigger creature, which survives (checked as it resolves)', () => {
    const g = board([]);
    push(g, FOUR.name);
    g.expect.zone(FOUR.name, 'battlefield');
    g.expect.zone(PUSH.name, 'graveyard');
  });

  test('revolt destroys mana value 4 or less, not 5, after a permanent of the caster left', () => {
    for (const [name, gone] of [
      [FOUR.name, true],
      [FIVE.name, false],
      [TWO.name, true],
    ] as const) {
      const g = board([TREAT.name]);
      g.act(0).activate(TREAT.name);
      settle(g);
      push(g, name);
      g.expect.zone(name, gone ? 'graveyard' : 'battlefield');
      g.expect.invariants();
    }
  });

  test("another player's permanent leaving is not revolt", () => {
    const g = table([PUSH, FOUR, TREAT], (s) =>
      s
        .seat(0)
        .hand(PUSH.name)
        .battlefield('Swamp')
        .seat(1)
        .battlefield(TREAT.name)
        .seat(2)
        .battlefield(FOUR.name),
    );
    g.act(0).pass();
    g.act(1).activate(TREAT.name);
    settle(g);
    push(g, FOUR.name);
    g.expect.zone(FOUR.name, 'battlefield');
  });
});
