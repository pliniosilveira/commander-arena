// Top 3,000 group 3: library searches. Each card is the real text of the golden corpus, played through applyAction.
import { describe, test } from 'vitest';
import { real, spell, table } from './convert-2500-g2-helpers';

const relic = spell('Relic', '', '{1}', 'Artifact');

/** Passes and answers the searches and discards until the stack is empty. */
function run(g: ReturnType<typeof table>, find: string): void {
  for (let i = 0; i < 100; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(find);
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
}

describe('Reckless Handling', () => {
  const HANDLING = real('Reckless Handling');

  test('the artifact found is discarded at random when it is the only card, and 2 damage hits each opponent (CR 701.23, 701.9, 701.24)', () => {
    const g = table(
      [HANDLING, relic],
      (s) =>
        s.seat(0).battlefield('Mountain', 'Mountain').hand(HANDLING.name).library(relic.name, 'Forest'),
      4,
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, relic.name);
    g.expect.zone(relic.name, 'graveyard');
    for (const seat of [1, 2, 3]) g.expect.life(seat, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a nonartifact card discarded deals no damage', () => {
    const g = table([HANDLING], (s) =>
      s.seat(0).battlefield('Mountain', 'Mountain').hand(HANDLING.name).library('Forest'),
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, 'Forest');
    for (const seat of [1, 2]) g.expect.life(seat, 40);
  });
});
