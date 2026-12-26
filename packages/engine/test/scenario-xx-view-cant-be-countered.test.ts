// CR 101.2, 113.6g: the view of a spell on the stack says when it can't be countered, also when the text that protects
// it is on a permanent, not on the spell. What the AI and the UI read; they see no other sign of it.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing';

const RHYTHM = 'SYNTHETIC Rhythm of the Wild';
const BEARS = 'Grizzly Bears';

function cast(board: string[]) {
  const g = scenario()
    .seat(0)
    .hand(BEARS)
    .battlefield('Forest', 'Forest', ...board)
    .seat(1)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(BEARS, { pay: true });
  return g.view(1).stack[0];
}

describe("the view of a spell that can't be countered", () => {
  test('a creature spell under a Rhythm of the Wild says so', () => {
    expect(cast([RHYTHM])?.restrictions).toContain('cantBeCountered');
  });

  test('without it, it does not', () => {
    expect(cast([])?.restrictions ?? []).not.toContain('cantBeCountered');
  });
});
