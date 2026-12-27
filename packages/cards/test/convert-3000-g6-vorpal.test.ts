// Ranks 2,500 to 3,000, group 6: Vorpal Sword. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const SWORD = real('Vorpal Sword');
const BEAR = creature('Bear', '', 2, 2, '{1}{G}');

const board = () =>
  table([SWORD, BEAR], (s) =>
    s
      .seat(0)
      .battlefield(SWORD.name, BEAR.name, ...Array.from({ length: 10 }, () => 'Swamp'))
      .seat(1)
      .battlefield('Plains'),
  );

/** Attacks seat 1 with the Bear and passes through combat. */
function hit(g: ReturnType<typeof board>) {
  for (let i = 0; i < 30 && g.state.pending?.kind !== 'declareAttackers'; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority') throw new Error(`stuck at ${d?.kind}`);
    g.act(d.seat).pass();
  }
  g.act(0).attack(BEAR.name, { player: 1 });
  for (let i = 0; i < 30 && g.state.pending?.kind !== 'declareBlockers'; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority') break;
    g.act(d.seat).pass();
  }
  if (g.state.pending?.kind === 'declareBlockers') g.act(1).declareBlockers([]);
  for (let i = 0; i < 30 && g.state.turn.phase === 'combat'; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority') break;
    g.act(d.seat).pass();
  }
}

/** Equips the Bear (the derived abilities are the two statics, the grant and then equip). */
function equip(g: ReturnType<typeof board>) {
  g.act(0).activate(SWORD.name, { ability: 4, targets: [BEAR.name], pay: true });
  settle(g);
  g.expect.attached(SWORD.name, BEAR.name);
}

describe('Vorpal Sword', () => {
  test('the equipped creature gets +2/+0 and has deathtouch', () => {
    const g = board();
    equip(g);
    g.expect.pt(BEAR.name, 4, 2);
    g.expect.derived(BEAR.name, { keywords: ['deathtouch'] });
  });

  test('without its ability, combat damage only costs life', () => {
    const g = board();
    equip(g);
    hit(g);
    g.expect.life(1, 36);
    g.expect.hasLost(1, false);
  });

  test('after its ability, a player dealt combat damage by the equipped creature loses the game', () => {
    const g = board();
    equip(g);
    g.act(0).activate(SWORD.name, { ability: 2, pay: true });
    settle(g);
    hit(g);
    g.expect.hasLost(1);
    g.expect.hasLost(2, false);
    g.expect.invariants();
  });
});
